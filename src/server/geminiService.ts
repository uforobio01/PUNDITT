import { GoogleGenAI } from '@google/genai';
import type {
  AccumulatorTicket,
  ChatMessage,
  FixturePrediction,
  FixturesResponse,
  NewsItem,
  NewsResponse,
  PoolFixture,
  SourceCitation,
  TeamAnalysis,
  TicketSelection,
  TicketTier,
  WeeklyPoolsResponse,
} from '../shared/types';
import {
  buildMarketOptions,
  combineAccumulator,
  computePoissonModel,
  deriveConfidence,
  safeShortCode,
  sanitizeHttpUrl,
} from './statsEngine';

const MODEL_NAME = 'gemini-helium';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractCitationsFromInteraction(interaction: any): SourceCitation[] {
  const seen = new Set<string>();
  const sources: SourceCitation[] = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block?.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann?.url) {
              const safeUrl = sanitizeHttpUrl(ann.url);
              if (safeUrl && !seen.has(safeUrl)) {
                seen.add(safeUrl);
                sources.push({
                  title: String(ann.title || new URL(safeUrl).hostname),
                  url: safeUrl,
                });
              }
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 12);
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
  // Strip markdown fences if model included them
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Locate outermost balanced JSON object
    const start = candidate.indexOf('{');
    if (start === -1) throw new Error('Model response did not contain valid JSON data.');
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let i = start; i < candidate.length; i++) {
      const ch = candidate[i];
      if (escape) {
        escape = false;
        continue;
      }
      if (ch === '\\') {
        escape = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            return JSON.parse(candidate.slice(start, i + 1));
          }
        }
      }
    }
    throw new Error('Could not parse structured JSON from AI search response.');
  }
}

async function runGroundedJson(prompt: string, systemInstruction: string): Promise<{ data: any; sources: SourceCitation[] }> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    input: prompt,
    system_instruction: systemInstruction,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const outputText = interaction.output_text ?? '';
  if (!outputText.trim()) {
    throw new Error('Empty response received from football intelligence engine.');
  }
  const sources = extractCitationsFromInteraction(interaction);
  const data = extractJsonObject(outputText);
  return { data, sources };
}

function normalizeFixture(raw: any, dateFallback: string, sources: SourceCitation[], idx: number): FixturePrediction {
  const homeTeam = String(raw.homeTeam || '').trim();
  const awayTeam = String(raw.awayTeam || '').trim();
  const homeSnapshot = raw.homeSnapshot
    ? {
        name: homeTeam,
        shortCode: safeShortCode(homeTeam),
        formLast5: raw.homeSnapshot.formLast5 || undefined,
        goalsScoredPerGame: typeof raw.homeSnapshot.goalsScoredPerGame === 'number' ? raw.homeSnapshot.goalsScoredPerGame : null,
        goalsConcededPerGame: typeof raw.homeSnapshot.goalsConcededPerGame === 'number' ? raw.homeSnapshot.goalsConcededPerGame : null,
        xGFor: typeof raw.homeSnapshot.xGFor === 'number' ? raw.homeSnapshot.xGFor : null,
        xGAgainst: typeof raw.homeSnapshot.xGAgainst === 'number' ? raw.homeSnapshot.xGAgainst : null,
        leaguePosition: typeof raw.homeSnapshot.leaguePosition === 'number' ? raw.homeSnapshot.leaguePosition : null,
        eloEstimate: typeof raw.homeSnapshot.eloEstimate === 'number' ? raw.homeSnapshot.eloEstimate : null,
        injuries: Array.isArray(raw.homeSnapshot.injuries) ? raw.homeSnapshot.injuries.map(String) : [],
        suspensions: Array.isArray(raw.homeSnapshot.suspensions) ? raw.homeSnapshot.suspensions.map(String) : [],
        expectedFormation: raw.homeSnapshot.expectedFormation || null,
      }
    : undefined;

  const awaySnapshot = raw.awaySnapshot
    ? {
        name: awayTeam,
        shortCode: safeShortCode(awayTeam),
        formLast5: raw.awaySnapshot.formLast5 || undefined,
        goalsScoredPerGame: typeof raw.awaySnapshot.goalsScoredPerGame === 'number' ? raw.awaySnapshot.goalsScoredPerGame : null,
        goalsConcededPerGame: typeof raw.awaySnapshot.goalsConcededPerGame === 'number' ? raw.awaySnapshot.goalsConcededPerGame : null,
        xGFor: typeof raw.awaySnapshot.xGFor === 'number' ? raw.awaySnapshot.xGFor : null,
        xGAgainst: typeof raw.awaySnapshot.xGAgainst === 'number' ? raw.awaySnapshot.xGAgainst : null,
        leaguePosition: typeof raw.awaySnapshot.leaguePosition === 'number' ? raw.awaySnapshot.leaguePosition : null,
        eloEstimate: typeof raw.awaySnapshot.eloEstimate === 'number' ? raw.awaySnapshot.eloEstimate : null,
        injuries: Array.isArray(raw.awaySnapshot.injuries) ? raw.awaySnapshot.injuries.map(String) : [],
        suspensions: Array.isArray(raw.awaySnapshot.suspensions) ? raw.awaySnapshot.suspensions.map(String) : [],
        expectedFormation: raw.awaySnapshot.expectedFormation || null,
      }
    : undefined;

  const poisson = computePoissonModel(homeSnapshot, awaySnapshot);

  const rawMarkets = Array.isArray(raw.availableMarkets)
    ? raw.availableMarkets
        .filter((m: any) => m && m.selection)
        .map((m: any) => ({
          market: String(m.market || 'Market'),
          selection: String(m.selection),
          odds: typeof m.odds === 'number' && m.odds > 1 ? Number(m.odds.toFixed(2)) : null,
          oddsSource: m.oddsSource ? String(m.oddsSource) : null,
          estimatedProbability: typeof m.estimatedProbability === 'number' ? Math.max(0.01, Math.min(0.99, m.estimatedProbability > 1 ? m.estimatedProbability / 100 : m.estimatedProbability)) : 0.5,
          modelEdge: null,
        }))
    : [];

  const availableMarkets = buildMarketOptions(poisson, rawMarkets);

  const rawProb =
    typeof raw.estimatedProbability === 'number'
      ? Number((raw.estimatedProbability <= 1 ? raw.estimatedProbability * 100 : raw.estimatedProbability).toFixed(1))
      : null;

  // Cross-check probability with Poisson model when matching selection exists
  const selectedMarket = String(raw.selectedMarket || 'Insufficient Data');
  const matchingPoissonOption = availableMarkets.find(
    (m) => m.selection.toLowerCase() === selectedMarket.toLowerCase()
  );
  const estimatedProbability =
    matchingPoissonOption && poisson
      ? Number((matchingPoissonOption.estimatedProbability * 100).toFixed(1))
      : rawProb;

  const dataReliability: FixturePrediction['dataReliability'] =
    ['Strong', 'Moderate', 'Limited', 'Insufficient'].includes(raw.dataReliability)
      ? raw.dataReliability
      : poisson
      ? 'Moderate'
      : 'Limited';

  const selectedOdds =
    typeof raw.selectedOdds === 'number' && raw.selectedOdds > 1
      ? Number(raw.selectedOdds.toFixed(2))
      : matchingPoissonOption?.odds ?? null;

  const validStatus = ['upcoming', 'live', 'postponed', 'completed', 'unknown'].includes(String(raw.status).toLowerCase())
    ? (String(raw.status).toLowerCase() as FixturePrediction['status'])
    : 'upcoming';

  const rowCitations: SourceCitation[] = Array.isArray(raw.citations)
    ? raw.citations
        .map((c: any) => ({ title: String(c?.title || 'Source'), url: sanitizeHttpUrl(c?.url) }))
        .filter((c: any): c is SourceCitation => Boolean(c.url))
    : [];

  return {
    id: String(raw.id || `${safeShortCode(homeTeam)}-${safeShortCode(awayTeam)}-${dateFallback}-${idx}`),
    homeTeam,
    awayTeam,
    homeCode: safeShortCode(homeTeam),
    awayCode: safeShortCode(awayTeam),
    competition: String(raw.competition || 'Unknown Competition'),
    country: raw.country ? String(raw.country) : undefined,
    date: String(raw.date || dateFallback),
    kickoffTime: String(raw.kickoffTime || 'TBD'),
    status: validStatus,
    score: raw.score ? String(raw.score) : null,
    venue: raw.venue ? String(raw.venue) : null,
    dataReliability,
    selectedMarket,
    selectedOdds,
    oddsVerified: Boolean(raw.oddsVerified && selectedOdds !== null),
    oddsProvider: raw.oddsProvider ? String(raw.oddsProvider) : matchingPoissonOption?.oddsSource ?? null,
    estimatedProbability,
    confidence: deriveConfidence(estimatedProbability, dataReliability),
    supportingStats: Array.isArray(raw.supportingStats) ? raw.supportingStats.map(String).slice(0, 6) : [],
    reasons: Array.isArray(raw.reasons) ? raw.reasons.map(String).slice(0, 5) : [],
    riskFactors: Array.isArray(raw.riskFactors) ? raw.riskFactors.map(String).slice(0, 4) : [],
    availableMarkets,
    poisson,
    homeSnapshot,
    awaySnapshot,
    headToHeadSummary: raw.headToHeadSummary ? String(raw.headToHeadSummary) : null,
    dataSource: String(raw.dataSource || 'Public web search (grounded)'),
    lastUpdated: new Date().toISOString(),
    citations: rowCitations.length > 0 ? rowCitations : sources.slice(0, 3),
    ambiguous: Boolean(raw.ambiguous),
    ambiguityNote: raw.ambiguityNote ? String(raw.ambiguityNote) : null,
  };
}

export async function fetchGroundedFixtures(date: string, league: string): Promise<FixturesResponse> {
  const leagueFilter = league && league.toLowerCase() !== 'all' ? `specifically focusing on ${league}` : 'across major football leagues (Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Championship, Eredivisie, Primeira Liga, UEFA competitions, AFCON/international fixtures, or other notable leagues playing on this date)';

  const systemInstruction = `You are PUNDIT, a rigorous, factual football analytics engine using live web search.
CRITICAL INTEGRITY RULES:
1. Search Google for REAL football matches scheduled on ${date} ${leagueFilter}.
2. NEVER invent fixtures, scores, odds, xG, injuries, or statistics. If a specific stat or bookmaker price cannot be found in search results, set it to null.
3. Only set oddsVerified to true when a real decimal bookmaker price appeared in search results.
4. Distinguish match status accurately: "upcoming", "live", "postponed", or "completed" (include "score" only if completed or live).
5. Return ONLY a valid JSON object matching the exact schema requested, with no markdown commentary outside the JSON.`;

  const prompt = `Retrieve real football matches scheduled for ${date} (${leagueFilter}). Include up to 10 real matches with verified fixture details, recent form/stats (last 5 form string like "WWDLW", goals scored/conceded per game, xG if publicly available, league position, injuries/suspensions), head-to-head summary, and publicly reported decimal bookmaker odds if found.

If NO major matches exist on ${date}, return "fixtures": [] and explain honestly in "coverageNote".

Return ONLY this JSON structure:
{
  "coverageNote": "string describing what sources/leagues were found and any gaps",
  "fixtures": [
    {
      "homeTeam": "string",
      "awayTeam": "string",
      "competition": "string",
      "country": "string",
      "date": "${date}",
      "kickoffTime": "HH:MM UTC",
      "status": "upcoming|live|postponed|completed",
      "score": "string or null",
      "venue": "string or null",
      "dataReliability": "Strong|Moderate|Limited|Insufficient",
      "selectedMarket": "e.g. Over 1.5 Goals | Home Win | BTTS Yes | Home or Draw (1X) | Under 2.5 Goals",
      "selectedOdds": number or null,
      "oddsVerified": boolean,
      "oddsProvider": "string or null",
      "estimatedProbability": number (0 to 100) or null,
      "supportingStats": ["concise factual stat 1", "stat 2"],
      "reasons": ["analytical reason 1", "reason 2"],
      "riskFactors": ["key risk 1"],
      "headToHeadSummary": "string or null",
      "dataSource": "source names",
      "availableMarkets": [
        { "market": "Match Result (1X2)", "selection": "Home Win", "odds": number or null, "oddsSource": "string or null", "estimatedProbability": 0.0 }
      ],
      "homeSnapshot": {
        "formLast5": "e.g. WWDLW",
        "goalsScoredPerGame": number or null,
        "goalsConcededPerGame": number or null,
        "xGFor": number or null,
        "xGAgainst": number or null,
        "leaguePosition": number or null,
        "injuries": ["player name"],
        "suspensions": ["player name"],
        "expectedFormation": "string or null"
      },
      "awaySnapshot": {
        "formLast5": "string",
        "goalsScoredPerGame": number or null,
        "goalsConcededPerGame": number or null,
        "xGFor": number or null,
        "xGAgainst": number or null,
        "leaguePosition": number or null,
        "injuries": ["player name"],
        "suspensions": ["player name"],
        "expectedFormation": "string or null"
      }
    }
  ]
}`;

  const { data, sources } = await runGroundedJson(prompt, systemInstruction);
  const rawFixtures = Array.isArray(data?.fixtures) ? data.fixtures : [];
  const fixtures: FixturePrediction[] = rawFixtures
    .filter((f: any) => f && f.homeTeam && f.awayTeam)
    .map((f: any, idx: number) => normalizeFixture(f, date, sources, idx));

  const compSet = new Set<string>();
  fixtures.forEach((f) => compSet.add(f.competition));

  return {
    date,
    league: league || 'All',
    fixtures,
    availableCompetitions: Array.from(compSet),
    sourceMode: 'live-grounded',
    lastUpdated: new Date().toISOString(),
    coverageNote: String(
      data?.coverageNote ||
        (fixtures.length > 0
          ? 'Fixtures and stats retrieved via live public web search grounding.'
          : 'No verifiable fixtures were returned for this date and filter.')
    ),
    sources,
  };
}

export async function analyzeUserFixtures(
  lines: Array<{ raw: string; userOdds: number | null }>,
  referenceDate: string
): Promise<{ fixtures: FixturePrediction[]; coverageNote: string; sources: SourceCitation[] }> {
  const formattedList = lines
    .map((l, i) => `${i + 1}. ${l.raw}${l.userOdds ? ` (user-supplied bookmaker odds: ${l.userOdds})` : ''}`)
    .join('\n');

  const systemInstruction = `You are PUNDIT, a football fixture resolution and statistical prediction engine.
CRITICAL INTEGRITY RULES:
1. For each user-submitted line, search Google to identify the real teams, competition, upcoming/recent fixture date, form, goals per game, xG (if publicly available), injuries, suspensions, H2H, and publicly available decimal odds.
2. NEVER pretend a fixture is identified if the team name is ambiguous or fictitious. Set "ambiguous": true and explain in "ambiguityNote".
3. NEVER fabricate stats or bookmaker prices. Leave unverified odds or missing stats as null.
4. Return ONLY valid JSON.`;

  const prompt = `Reference date: ${referenceDate}.
Analyse these user-submitted football fixtures:
${formattedList}

For every line, return one item in "fixtures" in the same order:
{
  "coverageNote": "summary of resolution and data availability",
  "fixtures": [
    {
      "homeTeam": "canonical home team name",
      "awayTeam": "canonical away team name",
      "competition": "competition or Unknown",
      "date": "YYYY-MM-DD or TBD",
      "kickoffTime": "HH:MM UTC or TBD",
      "status": "upcoming|live|postponed|completed|unknown",
      "score": "string or null",
      "ambiguous": boolean,
      "ambiguityNote": "string or null",
      "dataReliability": "Strong|Moderate|Limited|Insufficient",
      "selectedMarket": "best supported market or Insufficient Data",
      "selectedOdds": number or null,
      "oddsVerified": boolean,
      "oddsProvider": "string or null",
      "estimatedProbability": number (0..100) or null,
      "supportingStats": ["string"],
      "reasons": ["string"],
      "riskFactors": ["string"],
      "headToHeadSummary": "string or null",
      "dataSource": "sources used",
      "availableMarkets": [
        { "market": "Match Result (1X2)", "selection": "Home Win", "odds": number or null, "oddsSource": "string or null", "estimatedProbability": 0.0 }
      ],
      "homeSnapshot": {
        "formLast5": "string",
        "goalsScoredPerGame": number or null,
        "goalsConcededPerGame": number or null,
        "xGFor": number or null,
        "xGAgainst": number or null,
        "leaguePosition": number or null,
        "injuries": [],
        "suspensions": [],
        "expectedFormation": "string or null"
      },
      "awaySnapshot": {
        "formLast5": "string",
        "goalsScoredPerGame": number or null,
        "goalsConcededPerGame": number or null,
        "xGFor": number or null,
        "xGAgainst": number or null,
        "leaguePosition": number or null,
        "injuries": [],
        "suspensions": [],
        "expectedFormation": "string or null"
      }
    }
  ]
}`;

  const { data, sources } = await runGroundedJson(prompt, systemInstruction);
  const rawFixtures = Array.isArray(data?.fixtures) ? data.fixtures : [];
  const fixtures = rawFixtures.map((f: any, idx: number) => {
    const normalized = normalizeFixture(f, referenceDate, sources, idx);
    const userOdds = lines[idx]?.userOdds ?? null;
    if (userOdds && userOdds > 1) {
      normalized.userEnteredOdds = Number(userOdds.toFixed(2));
      if (normalized.selectedOdds === null) {
        normalized.selectedOdds = normalized.userEnteredOdds;
        normalized.oddsProvider = 'User-supplied odds';
        normalized.oddsVerified = false;
      }
    }
    return normalized;
  });

  return {
    fixtures,
    coverageNote: String(data?.coverageNote || 'User-submitted fixtures analysed using grounded public web search and Poisson modeling.'),
    sources,
  };
}

export async function generateAccumulatorTicket(
  fixtures: FixturePrediction[],
  tier: TicketTier,
  date: string,
  excludeIds: string[] = []
): Promise<AccumulatorTicket> {
  const tierConfig: Record<TicketTier, { title: string; target: number; risk: AccumulatorTicket['riskClassification']; minLegOdds: number; maxLegOdds: number }> = {
    'favourite-20': { title: 'PUNDIT Favourite 20', target: 20, risk: 'High', minLegOdds: 1.4, maxLegOdds: 3.6 },
    'alt-20': { title: 'Alternative 20 Odds', target: 20, risk: 'High', minLegOdds: 1.45, maxLegOdds: 4.0 },
    'odds-10': { title: '10 Odds Combination', target: 10, risk: 'Moderate-High', minLegOdds: 1.35, maxLegOdds: 2.8 },
    'odds-30': { title: '30 Odds Combination', target: 30, risk: 'Very High', minLegOdds: 1.55, maxLegOdds: 4.5 },
    'odds-50': { title: '50 Odds Combination', target: 50, risk: 'Extreme', minLegOdds: 1.75, maxLegOdds: 5.2 },
    'high-risk': { title: 'High-Risk Accumulator', target: 75, risk: 'Extreme', minLegOdds: 1.85, maxLegOdds: 6.5 },
  };

  const cfg = tierConfig[tier];

  // Collect candidate market legs ONLY where real odds exist (odds !== null && > 1.05) and data is not Insufficient
  interface CandidateLeg {
    fixture: FixturePrediction;
    market: string;
    odds: number;
    oddsVerified: boolean;
    oddsSource: string;
    prob: number;
    score: number;
  }

  const candidates: CandidateLeg[] = [];
  for (const f of fixtures) {
    if (f.status === 'completed' || f.status === 'postponed' || f.dataReliability === 'Insufficient') continue;
    if (excludeIds.includes(f.id) && fixtures.length > 5) continue;

    // Gather verified odds options from availableMarkets + primary selection
    const legMap = new Map<string, CandidateLeg>();
    if (f.selectedOdds && f.selectedOdds > 1.05 && f.estimatedProbability && f.estimatedProbability >= 20) {
      const prob = f.estimatedProbability;
      const implied = (1 / f.selectedOdds) * 100;
      const edge = prob - implied;
      legMap.set(f.selectedMarket.toLowerCase(), {
        fixture: f,
        market: f.selectedMarket,
        odds: f.selectedOdds,
        oddsVerified: f.oddsVerified,
        oddsSource: f.oddsProvider || f.dataSource,
        prob,
        score: prob * 0.7 + edge * 1.4,
      });
    }

    for (const m of f.availableMarkets) {
      if (m.odds && m.odds >= cfg.minLegOdds && m.odds <= cfg.maxLegOdds) {
        const prob = m.estimatedProbability * 100;
        if (prob < 18) continue;
        const implied = (1 / m.odds) * 100;
        const edge = prob - implied;
        const key = m.selection.toLowerCase();
        if (!legMap.has(key)) {
          legMap.set(key, {
            fixture: f,
            market: m.selection,
            odds: m.odds,
            oddsVerified: Boolean(m.oddsSource),
            oddsSource: m.oddsSource || f.dataSource,
            prob,
            score: prob * 0.7 + edge * 1.4,
          });
        }
      }
    }

    candidates.push(...legMap.values());
  }

  // Deduplicate to at most one best leg per fixture when searching for target odds
  const groupedByFixture = new Map<string, CandidateLeg[]>();
  for (const c of candidates) {
    const arr = groupedByFixture.get(c.fixture.id) ?? [];
    arr.push(c);
    groupedByFixture.set(c.fixture.id, arr);
  }

  const eligibleFixtureIds = Array.from(groupedByFixture.keys());

  if (eligibleFixtureIds.length < 2) {
    return {
      id: `${tier}-${Date.now()}`,
      tier,
      title: cfg.title,
      targetOdds: cfg.target,
      combinedOdds: 0,
      combinedProbability: 0,
      impliedProbability: 0,
      riskClassification: cfg.risk,
      selections: [],
      correlationWarning: 'No ticket generated — accumulator correlation warning applies whenever multiple outcomes are combined.',
      honestyNotice: 'PUNDIT will never force a selection or fabricate bookmaker odds just to hit a target multiplier.',
      createdAt: new Date().toISOString(),
      sources: fixtures.flatMap((f) => f.citations).slice(0, 6),
      insufficient: true,
      insufficientReason: `Only ${eligibleFixtureIds.length} upcoming match(es) on ${date} currently have verifiable bookmaker decimal odds in the retrieved dataset. Load more fixtures or supply bookmaker odds in Predict My Games rather than fabricating prices.`,
    };
  }

  // Sort each fixture's legs by value score descending, keep top 3 per fixture for bounded combination search
  const topPerFixture = eligibleFixtureIds.map((fid) =>
    (groupedByFixture.get(fid) ?? []).sort((a, b) => b.score - a.score).slice(0, 3)
  );

  // Pick best combination of 2..5 distinct fixtures closest to cfg.target (preferring fewer legs on tie & higher probability)
  let bestCombo: CandidateLeg[] = [];
  let bestObjective = -Infinity;

  const limitedFixtures = topPerFixture.slice(0, 10); // keep search instantaneous

  function search(startIdx: number, chosen: CandidateLeg[], prodOdds: number, prodProb: number) {
    if (chosen.length >= 2 && chosen.length <= 5) {
      const logError = Math.abs(Math.log(prodOdds / cfg.target));
      // Strong reward for being near target odds, rewarding higher true probability and fewer legs
      const probBonus = Math.log(Math.max(0.001, prodProb)) * 0.45;
      const legPenalty = chosen.length * 0.14;
      const objective = -logError * 2.1 + probBonus - legPenalty;
      if (objective > bestObjective) {
        bestObjective = objective;
        bestCombo = [...chosen];
      }
    }
    if (chosen.length === 5 || startIdx >= limitedFixtures.length) return;
    // Prune branches already far over target
    if (prodOdds > cfg.target * 2.2) return;

    for (let i = startIdx; i < limitedFixtures.length; i++) {
      for (const leg of limitedFixtures[i]) {
        chosen.push(leg);
        search(i + 1, chosen, prodOdds * leg.odds, prodProb * (leg.prob / 100));
        chosen.pop();
      }
    }
  }

  search(0, [], 1, 1);

  if (bestCombo.length === 0) {
    return {
      id: `${tier}-${Date.now()}`,
      tier,
      title: cfg.title,
      targetOdds: cfg.target,
      combinedOdds: 0,
      combinedProbability: 0,
      impliedProbability: 0,
      riskClassification: cfg.risk,
      selections: [],
      correlationWarning: 'Insufficient verified odds to form a valid combination.',
      honestyNotice: 'PUNDIT does not invent odds to satisfy a target accumulator.',
      createdAt: new Date().toISOString(),
      sources: [],
      insufficient: true,
      insufficientReason: 'Available verified markets do not combine cleanly within safe risk bounds.',
    };
  }

  const selections: TicketSelection[] = bestCombo.map((leg) => ({
    fixtureId: leg.fixture.id,
    match: `${leg.fixture.homeTeam} vs ${leg.fixture.awayTeam}`,
    homeTeam: leg.fixture.homeTeam,
    awayTeam: leg.fixture.awayTeam,
    competition: leg.fixture.competition,
    kickoffTime: leg.fixture.kickoffTime,
    date: leg.fixture.date,
    market: leg.market,
    odds: leg.odds,
    oddsVerified: leg.oddsVerified,
    oddsSource: leg.oddsSource,
    estimatedProbability: Number(leg.prob.toFixed(1)),
    confidence: deriveConfidence(leg.prob, leg.fixture.dataReliability),
    reasoning: leg.fixture.reasons[0] || leg.fixture.supportingStats[0] || 'Selected from Poisson/xG probability and available odds balance.',
    riskNote: leg.fixture.riskFactors[0] || 'Football outcomes carry high match-level variance.',
    citations: leg.fixture.citations.slice(0, 2),
  }));

  const math = combineAccumulator(selections);
  const diffRatio = Math.abs(math.combinedOdds - cfg.target) / cfg.target;
  const honestyNotice =
    diffRatio > 0.25
      ? `Closest supported combination achieved ${math.combinedOdds.toFixed(2)} odds across ${selections.length} legs rather than forcing extra high-risk fixtures to hit ${cfg.target.toFixed(2)}.`
      : null;

  const sourceMap = new Map<string, SourceCitation>();
  for (const s of selections) {
    for (const c of s.citations) sourceMap.set(c.url, c);
  }

  return {
    id: `${tier}-${Date.now()}`,
    tier,
    title: cfg.title,
    targetOdds: cfg.target,
    combinedOdds: math.combinedOdds,
    combinedProbability: math.combinedProbability,
    impliedProbability: math.impliedProbability,
    riskClassification: cfg.risk,
    selections,
    correlationWarning:
      'Combined probability multiplies individual leg estimates assuming statistical independence. Real match outcomes can be correlated (weather, scheduling, shared competition swings), so actual joint hit probability may differ materially.',
    honestyNotice,
    createdAt: new Date().toISOString(),
    sources: Array.from(sourceMap.values()).slice(0, 8),
  };
}

export async function fetchGroundedPools(referenceDate: string): Promise<WeeklyPoolsResponse> {
  const systemInstruction = `You are PUNDIT's football pools intelligence engine.
Search Google for the current week's REAL football pools fixture list (e.g., UK Football Pools / Premier League & Championship / Classic Pools weekly coupon near ${referenceDate}).
NEVER invent fixture numbers, match pairings, or official results. If official results are not yet played, leave officialResult and outcome as null. Return ONLY valid JSON.`;

  const prompt = `Search for the latest weekly football pools coupon fixtures around ${referenceDate} (e.g., UK Football Pools / Classic Pools / weekend EFL & Premier League coupon). Return up to 15 real fixtures with provider name, week label/number, Home/Away teams, competition, kickoff, H2H note, stats note, and official result ONLY if already completed.

Return ONLY this JSON:
{
  "provider": "string (e.g. UK Football Pools / Official League Weekend Coupon)",
  "weekLabel": "string (e.g. Week 21 or Dec 26–29 Coupon)",
  "season": "string (e.g. 2026/27)",
  "coverageNote": "string describing source and whether official results are available yet",
  "fixtures": [
    {
      "fixtureNumber": 1,
      "homeTeam": "string",
      "awayTeam": "string",
      "competition": "string",
      "kickoff": "string",
      "prediction": "1|X|2|1X|X2|12",
      "predictionLabel": "Home Win | Draw | Away Win | Home/Draw",
      "category": "Strong Home|Potential Draw|Away Selection|Alternative",
      "confidence": "High|Moderate|Low|Insufficient Data",
      "estimatedProb": number (0..100) or null,
      "h2hNote": "string",
      "statsNote": "string",
      "officialResult": "string or null",
      "outcome": "1|X|2|null"
    }
  ]
}`;

  const { data, sources } = await runGroundedJson(prompt, systemInstruction);
  const rawFixtures = Array.isArray(data?.fixtures) ? data.fixtures : [];

  const fixtures: PoolFixture[] = rawFixtures
    .filter((f: any) => f && f.homeTeam && f.awayTeam)
    .map((f: any, idx: number) => {
      const pred = ['1', 'X', '2', '1X', 'X2', '12'].includes(f.prediction) ? f.prediction : '1X';
      const outcome = ['1', 'X', '2'].includes(f.outcome) ? f.outcome : null;
      const correct = outcome ? pred.includes(outcome) : null;
      return {
        fixtureNumber: typeof f.fixtureNumber === 'number' ? f.fixtureNumber : idx + 1,
        homeTeam: String(f.homeTeam),
        awayTeam: String(f.awayTeam),
        competition: String(f.competition || 'Unknown'),
        kickoff: String(f.kickoff || 'TBD'),
        prediction: pred,
        predictionLabel: String(f.predictionLabel || pred),
        category: ['Strong Home', 'Potential Draw', 'Away Selection', 'Alternative'].includes(f.category)
          ? f.category
          : 'Alternative',
        confidence: ['High', 'Moderate', 'Low', 'Insufficient Data'].includes(f.confidence)
          ? f.confidence
          : 'Moderate',
        estimatedProb: typeof f.estimatedProb === 'number' ? Number(f.estimatedProb.toFixed(1)) : null,
        h2hNote: String(f.h2hNote || 'Limited H2H detail retrieved.'),
        statsNote: String(f.statsNote || 'Form metrics unavailable.'),
        officialResult: f.officialResult ? String(f.officialResult) : null,
        outcome,
        correct,
      };
    });

  const settled = fixtures.filter((f) => f.outcome !== null);
  const correctCount = settled.filter((f) => f.correct === true).length;

  return {
    provider: String(data?.provider || 'Public Football Pools Feed'),
    weekLabel: String(data?.weekLabel || `Week of ${referenceDate}`),
    season: String(data?.season || '2026/27'),
    fixtures,
    summary: {
      total: fixtures.length,
      strongHomes: fixtures.filter((f) => f.category === 'Strong Home').length,
      potentialDraws: fixtures.filter((f) => f.category === 'Potential Draw').length,
      awaySelections: fixtures.filter((f) => f.category === 'Away Selection').length,
      settledCount: settled.length,
      correctCount,
      accuracyPct: settled.length > 0 ? Number(((correctCount / settled.length) * 100).toFixed(1)) : null,
    },
    resultsAvailable: settled.length > 0,
    coverageNote: String(data?.coverageNote || 'Weekly coupon retrieved from public web sources.'),
    lastUpdated: new Date().toISOString(),
    sources,
  };
}

export async function fetchGroundedNews(league: string, referenceDate: string): Promise<NewsResponse> {
  const scope = league && league.toLowerCase() !== 'latest' && league.toLowerCase() !== 'all'
    ? league
    : 'major football leagues (Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Champions League)';

  const systemInstruction = `You are PUNDIT's football news intelligence editor.
Retrieve REAL recent football news items near ${referenceDate} covering injuries, suspensions, transfers, managerial changes, tactical updates, squad news, and league stories.
CRITICAL:
- NEVER present rumours as confirmed facts. Classify every item strictly as "Confirmed", "Report", or "Rumour".
- NEVER invent headlines, quotes, or source URLs. Only include real URLs returned by Google Search. Return ONLY valid JSON.`;

  const prompt = `Search for the latest 10 real football news items around ${referenceDate} for ${scope} (focus on injuries, suspensions, transfers, managerial updates, form, and formations).
Return ONLY this JSON:
{
  "coverageNote": "string summarizing sources scanned",
  "items": [
    {
      "headline": "string",
      "summary": "2-sentence factual summary",
      "team": "club or league",
      "league": "Premier League | La Liga | Serie A | Bundesliga | Ligue 1 | Champions League | Other",
      "category": "Injuries | Suspensions | Transfers | Managerial | Team Form | Tactics | Squad Update | League",
      "source": "publication name",
      "publishedAt": "YYYY-MM-DD or relative date string",
      "url": "https://... or null",
      "verification": "Confirmed | Report | Rumour"
    }
  ]
}`;

  const { data, sources } = await runGroundedJson(prompt, systemInstruction);
  const rawItems = Array.isArray(data?.items) ? data.items : [];
  const validCategories: NewsItem['category'][] = [
    'Injuries',
    'Suspensions',
    'Transfers',
    'Managerial',
    'Team Form',
    'Tactics',
    'Squad Update',
    'League',
  ];

  const items: NewsItem[] = rawItems
    .filter((n: any) => n && n.headline)
    .map((n: any, idx: number) => ({
      id: `news-${Date.now()}-${idx}`,
      headline: String(n.headline),
      summary: String(n.summary || ''),
      team: String(n.team || 'Football'),
      league: String(n.league || 'Other'),
      category: validCategories.includes(n.category) ? n.category : 'League',
      source: String(n.source || 'Sports Press'),
      publishedAt: String(n.publishedAt || referenceDate),
      url: sanitizeHttpUrl(n.url),
      verification: ['Confirmed', 'Report', 'Rumour'].includes(n.verification) ? n.verification : 'Report',
    }));

  return {
    league: league || 'Latest',
    items,
    lastUpdated: new Date().toISOString(),
    coverageNote: String(data?.coverageNote || 'News aggregated from publicly accessible sports publications via live search grounding.'),
    sources,
  };
}

export async function fetchGroundedTeamAnalysis(teamName: string, referenceDate: string): Promise<TeamAnalysis> {
  const systemInstruction = `You are PUNDIT's club scouting & statistical analyst.
Search Google for REAL, current statistics, standings, last 5 match results, last 10 summary, home/away records, xG (if publicly available), clean sheets, BTTS%, Over/Under 2.5%, injuries, suspensions, expected formation, and recent news for the requested football club as of ${referenceDate}.
NEVER fabricate numbers. Use null where a metric cannot be verified. Return ONLY valid JSON.`;

  const prompt = `Build a comprehensive, factual team intelligence report for "${teamName}" as of ${referenceDate}.
Return ONLY this JSON:
{
  "name": "official club name",
  "league": "league name",
  "country": "country",
  "stadium": "stadium or null",
  "manager": "current manager or null",
  "leaguePosition": number or null,
  "points": number or null,
  "played": number or null,
  "formString": "e.g. WWDLW",
  "last5": [
    { "date": "YYYY-MM-DD", "opponent": "string", "venue": "H|A", "score": "e.g. 2-1", "result": "W|D|L", "competition": "string" }
  ],
  "last10Summary": { "played": 10, "won": 0, "drawn": 0, "lost": 0, "goalsFor": 0, "goalsAgainst": 0 },
  "homeRecord": "e.g. W6 D2 L1",
  "awayRecord": "e.g. W4 D3 L2",
  "stats": {
    "goalsScoredPerGame": number or null,
    "goalsConcededPerGame": number or null,
    "xGForPerGame": number or null,
    "xGAgainstPerGame": number or null,
    "cleanSheetPct": number or null,
    "bttsPct": number or null,
    "over15Pct": number or null,
    "over25Pct": number or null,
    "under25Pct": number or null
  },
  "injuries": [{ "player": "string", "detail": "string", "status": "Out|Doubtful" }],
  "suspensions": [{ "player": "string", "detail": "string" }],
  "expectedFormation": "e.g. 4-3-3 or null",
  "recentNews": [{ "headline": "string", "source": "string", "date": "string", "url": "https://... or null" }],
  "tacticalNote": "concise factual tactical overview",
  "coverageNote": "note on data completeness & sources"
}`;

  const { data, sources } = await runGroundedJson(prompt, systemInstruction);
  const name = String(data?.name || teamName);

  return {
    name,
    shortCode: safeShortCode(name),
    league: String(data?.league || 'Unknown League'),
    country: String(data?.country || ''),
    stadium: data?.stadium ? String(data.stadium) : null,
    manager: data?.manager ? String(data.manager) : null,
    leaguePosition: typeof data?.leaguePosition === 'number' ? data.leaguePosition : null,
    points: typeof data?.points === 'number' ? data.points : null,
    played: typeof data?.played === 'number' ? data.played : null,
    formString: String(data?.formString || ''),
    last5: Array.isArray(data?.last5)
      ? data.last5.slice(0, 5).map((m: any) => ({
          date: String(m?.date || ''),
          opponent: String(m?.opponent || ''),
          venue: m?.venue === 'A' ? 'A' : 'H',
          score: String(m?.score || ''),
          result: ['W', 'D', 'L'].includes(m?.result) ? m.result : 'D',
          competition: String(m?.competition || ''),
        }))
      : [],
    last10Summary: {
      played: Number(data?.last10Summary?.played ?? 0),
      won: Number(data?.last10Summary?.won ?? 0),
      drawn: Number(data?.last10Summary?.drawn ?? 0),
      lost: Number(data?.last10Summary?.lost ?? 0),
      goalsFor: Number(data?.last10Summary?.goalsFor ?? 0),
      goalsAgainst: Number(data?.last10Summary?.goalsAgainst ?? 0),
    },
    homeRecord: String(data?.homeRecord || 'Not available'),
    awayRecord: String(data?.awayRecord || 'Not available'),
    stats: {
      goalsScoredPerGame: typeof data?.stats?.goalsScoredPerGame === 'number' ? data.stats.goalsScoredPerGame : null,
      goalsConcededPerGame: typeof data?.stats?.goalsConcededPerGame === 'number' ? data.stats.goalsConcededPerGame : null,
      xGForPerGame: typeof data?.stats?.xGForPerGame === 'number' ? data.stats.xGForPerGame : null,
      xGAgainstPerGame: typeof data?.stats?.xGAgainstPerGame === 'number' ? data.stats.xGAgainstPerGame : null,
      cleanSheetPct: typeof data?.stats?.cleanSheetPct === 'number' ? data.stats.cleanSheetPct : null,
      bttsPct: typeof data?.stats?.bttsPct === 'number' ? data.stats.bttsPct : null,
      over15Pct: typeof data?.stats?.over15Pct === 'number' ? data.stats.over15Pct : null,
      over25Pct: typeof data?.stats?.over25Pct === 'number' ? data.stats.over25Pct : null,
      under25Pct: typeof data?.stats?.under25Pct === 'number' ? data.stats.under25Pct : null,
    },
    injuries: Array.isArray(data?.injuries)
      ? data.injuries.map((i: any) => ({
          player: String(i?.player || ''),
          detail: String(i?.detail || ''),
          status: String(i?.status || 'Doubtful'),
        }))
      : [],
    suspensions: Array.isArray(data?.suspensions)
      ? data.suspensions.map((s: any) => ({
          player: String(s?.player || ''),
          detail: String(s?.detail || ''),
        }))
      : [],
    expectedFormation: data?.expectedFormation ? String(data.expectedFormation) : null,
    recentNews: Array.isArray(data?.recentNews)
      ? data.recentNews.slice(0, 5).map((n: any) => ({
          headline: String(n?.headline || ''),
          source: String(n?.source || 'Press'),
          date: String(n?.date || ''),
          url: sanitizeHttpUrl(n?.url),
        }))
      : [],
    tacticalNote: String(data?.tacticalNote || 'No tactical summary retrieved.'),
    lastUpdated: new Date().toISOString(),
    coverageNote: String(data?.coverageNote || 'Club data retrieved via live public web search grounding.'),
    sources,
  };
}

export async function askPunditAssistant(
  question: string,
  history: ChatMessage[],
  referenceDate: string
): Promise<{ text: string; sources: SourceCitation[] }> {
  const ai = getAiClient();
  const compactHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'PUNDIT'}: ${m.text}`)
    .join('\n');

  const prompt = `${compactHistory ? `Recent conversation:\n${compactHistory}\n\n` : ''}Today's date: ${referenceDate}.\nUser question: ${question}`;

  const systemInstruction = `You are ASK PUNDIT, the AI football analytics assistant for PUNDIT ("Where Football Data Meets Intelligent Predictions").
RULES:
- Use Google Search to verify live fixtures, form, injuries, suspensions, standings, and news.
- Distinguish clearly between verified retrieved facts and statistical estimates/probabilities.
- Never claim access to private forums, secret leaks, or guaranteed outcomes.
- Keep responses concise, structured, and easy to read on mobile phones (use short paragraphs and clean bullets).
- Never claim a prediction is guaranteed or risk-free.`;

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    input: prompt,
    system_instruction: systemInstruction,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const text = interaction.output_text?.trim() || 'I could not retrieve reliable data for that query right now.';
  const sources = extractCitationsFromInteraction(interaction);
  return { text, sources };
}

export async function askPunditWithLiveContext(
  question: string,
  history: ChatMessage[],
  liveContextSummary: string,
  sources: SourceCitation[],
  referenceDate: string
): Promise<{ text: string; sources: SourceCitation[] }> {
  const ai = getAiClient();
  const compactHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'PUNDIT'}: ${m.text}`)
    .join('\n');

  const prompt = [
    `Today's date: ${referenceDate}.`,
    `LIVE VERIFIED FOOTBALL DATA (from ESPN Public Football API + Dixon-Coles Poisson Engine):`,
    liveContextSummary,
    compactHistory ? `\nRecent conversation:\n${compactHistory}` : '',
    `\nUser question: ${question}`,
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = `You are ASK PUNDIT, the AI football analytics assistant for PUNDIT ("Where Football Data Meets Intelligent Predictions").
RULES:
- Base your answer strictly on the LIVE VERIFIED FOOTBALL DATA provided below whenever relevant.
- Distinguish clearly between verified retrieved match facts/odds and Poisson model probability estimates.
- Never invent fixtures, scores, injuries, or bookmaker odds not present in the context. If a specific detail is not listed, state that clearly.
- Keep responses concise, structured, and mobile-friendly. Never claim guaranteed winnings.`;

  const interaction = await ai.interactions.create({
    model: MODEL_NAME,
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
  });

  const text = interaction.output_text?.trim() || 'Unable to generate an answer right now.';
  return { text, sources: sources.slice(0, 6) };
}

