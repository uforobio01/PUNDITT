import type {
  FixturePrediction,
  FixturesResponse,
  MarketOption,
  NewsItem,
  NewsResponse,
  PoolFixture,
  SourceCitation,
  TeamAnalysis,
  TeamMatchResult,
  TeamMatchSnapshot,
  WeeklyPoolsResponse,
} from '../shared/types';
import {
  buildMarketOptions,
  computePoissonModel,
  deriveConfidence,
  safeShortCode,
  sanitizeHttpUrl,
} from './statsEngine';

interface LeagueDef {
  slug: string;
  name: string;
  country: string;
  poolsRelevant?: boolean;
}

export const SUPPORTED_LEAGUES: LeagueDef[] = [
  { slug: 'eng.1', name: 'Premier League', country: 'England', poolsRelevant: true },
  { slug: 'eng.2', name: 'Championship', country: 'England', poolsRelevant: true },
  { slug: 'eng.3', name: 'League One', country: 'England', poolsRelevant: true },
  { slug: 'eng.4', name: 'League Two', country: 'England', poolsRelevant: true },
  { slug: 'sco.1', name: 'Scottish Premiership', country: 'Scotland', poolsRelevant: true },
  { slug: 'esp.1', name: 'La Liga', country: 'Spain' },
  { slug: 'ita.1', name: 'Serie A', country: 'Italy' },
  { slug: 'ger.1', name: 'Bundesliga', country: 'Germany' },
  { slug: 'fra.1', name: 'Ligue 1', country: 'France' },
  { slug: 'uefa.champions', name: 'Champions League', country: 'Europe' },
  { slug: 'ned.1', name: 'Eredivisie', country: 'Netherlands' },
  { slug: 'por.1', name: 'Primeira Liga', country: 'Portugal' },
];

interface StandingEntry {
  teamId: string;
  teamName: string;
  shortName: string;
  logo: string | null;
  leagueSlug: string;
  leagueName: string;
  country: string;
  rank: number | null;
  points: number | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalsScoredPerGame: number | null;
  goalsConcededPerGame: number | null;
  eloEstimate: number;
}

// Lightweight in-memory cache so repeated lookups never hammer public feeds
const feedCache = new Map<string, { value: any; expiresAt: number }>();

async function fetchJsonCached<T>(url: string, ttlMs = 5 * 60_000): Promise<T | null> {
  const hit = feedCache.get(url);
  if (hit && Date.now() < hit.expiresAt) return hit.value as T;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'PUNDIT-Football-Intelligence/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as T;
    feedCache.set(url, { value: data, expiresAt: Date.now() + ttlMs });
    return data;
  } catch {
    return null;
  }
}

export function americanToDecimal(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toUpperCase();
  if (s === 'EVEN' || s === 'EV') return 2.0;
  const num = Number(s.replace(/[^\d.+-]/g, ''));
  if (!Number.isFinite(num) || num === 0) return null;
  if (num > 0) return Number((1 + num / 100).toFixed(2));
  return Number((1 + 100 / Math.abs(num)).toFixed(2));
}

function normalizeTeamKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fc|cf|sc|afc|ac|as|ssc|sv|vfb|vfl|rb|tsg|rc|ud|cd|sd|real|sporting|united|city|rovers|wanderers|athletic|town|county|albion)\b/g, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamNamesMatch(a: string, b: string): boolean {
  const al = a.toLowerCase().trim();
  const bl = b.toLowerCase().trim();
  if (al === bl || al.includes(bl) || bl.includes(al)) return true;
  const ak = normalizeTeamKey(a);
  const bk = normalizeTeamKey(b);
  return Boolean(ak && bk && (ak === bk || ak.includes(bk) || bk.includes(ak)));
}

function parseStatVal(stats: any[], name: string): number | null {
  const item = stats?.find((s: any) => s?.name === name);
  const n = Number(item?.value);
  return Number.isFinite(n) ? n : null;
}

async function fetchLeagueStandings(league: LeagueDef): Promise<StandingEntry[]> {
  const url = `https://site.api.espn.com/apis/v2/sports/soccer/${league.slug}/standings`;
  const data = await fetchJsonCached<any>(url, 15 * 60_000);
  const rawEntries: any[] = data?.children?.[0]?.standings?.entries ?? [];
  if (!rawEntries.length) return [];

  return rawEntries.map((e) => {
    const stats = Array.isArray(e?.stats) ? e.stats : [];
    const played = parseStatVal(stats, 'gamesPlayed') ?? 0;
    const wins = parseStatVal(stats, 'wins') ?? 0;
    const draws = parseStatVal(stats, 'ties') ?? 0;
    const losses = parseStatVal(stats, 'losses') ?? 0;
    const goalsFor = parseStatVal(stats, 'pointsFor') ?? 0;
    const goalsAgainst = parseStatVal(stats, 'pointsAgainst') ?? 0;
    const rank = parseStatVal(stats, 'rank');
    const points = parseStatVal(stats, 'points');
    const ppg = played > 0 ? (points ?? wins * 3 + draws) / played : 1.3;
    const gdPerGame = played > 0 ? (goalsFor - goalsAgainst) / played : 0;

    return {
      teamId: String(e?.team?.id || ''),
      teamName: String(e?.team?.displayName || e?.team?.name || ''),
      shortName: String(e?.team?.shortDisplayName || e?.team?.abbreviation || ''),
      logo: sanitizeHttpUrl(e?.team?.logos?.[0]?.href),
      leagueSlug: league.slug,
      leagueName: league.name,
      country: league.country,
      rank,
      points,
      played,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      goalsScoredPerGame: played > 0 ? Number((goalsFor / played).toFixed(2)) : null,
      goalsConcededPerGame: played > 0 ? Number((goalsAgainst / played).toFixed(2)) : null,
      eloEstimate: Math.round(1450 + ppg * 135 + gdPerGame * 95),
    };
  });
}

async function fetchAllStandingsMap(): Promise<Map<string, StandingEntry>> {
  const map = new Map<string, StandingEntry>();
  const settled = await Promise.allSettled(SUPPORTED_LEAGUES.map((l) => fetchLeagueStandings(l)));
  for (const res of settled) {
    if (res.status === 'fulfilled') {
      for (const entry of res.value) {
        if (entry.teamId) map.set(`${entry.leagueSlug}:${entry.teamId}`, entry);
        map.set(`name:${entry.teamName.toLowerCase()}`, entry);
      }
    }
  }
  return map;
}

function findLeagueByLabel(label: string): LeagueDef[] {
  const lower = label.toLowerCase().trim();
  if (!lower || lower === 'all' || lower === 'latest') return SUPPORTED_LEAGUES;
  const exact = SUPPORTED_LEAGUES.filter(
    (l) =>
      l.name.toLowerCase() === lower ||
      l.slug.toLowerCase() === lower ||
      l.name.toLowerCase().includes(lower)
  );
  return exact.length > 0 ? exact : SUPPORTED_LEAGUES;
}

function formatUtcKickoff(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return 'TBD';
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm} UTC`;
  } catch {
    return 'TBD';
  }
}

function mapEspnStatus(statusType: any): FixturePrediction['status'] {
  const state = String(statusType?.state || '').toLowerCase();
  const name = String(statusType?.name || '').toLowerCase();
  if (name.includes('postponed') || name.includes('canceled') || name.includes('abandoned')) return 'postponed';
  if (state === 'in' || name.includes('in_progress') || name.includes('halftime')) return 'live';
  if (state === 'post' || statusType?.completed) return 'completed';
  if (state === 'pre') return 'upcoming';
  return 'unknown';
}

function buildOddsOptionsFromEspn(oddsObj: any, providerName: string): MarketOption[] {
  if (!oddsObj) return [];
  const list: MarketOption[] = [];

  const homeMl = americanToDecimal(oddsObj?.moneyline?.home?.close?.odds ?? oddsObj?.moneyline?.home?.open?.odds);
  const drawMl = americanToDecimal(
    oddsObj?.moneyline?.draw?.close?.odds ??
      oddsObj?.moneyline?.draw?.open?.odds ??
      oddsObj?.drawOdds?.moneyLine
  );
  const awayMl = americanToDecimal(oddsObj?.moneyline?.away?.close?.odds ?? oddsObj?.moneyline?.away?.open?.odds);

  if (homeMl) {
    list.push({ market: 'Match Result (1X2)', selection: 'Home Win', odds: homeMl, oddsSource: providerName, estimatedProbability: 0.4, modelEdge: null });
  }
  if (drawMl) {
    list.push({ market: 'Match Result (1X2)', selection: 'Draw', odds: drawMl, oddsSource: providerName, estimatedProbability: 0.25, modelEdge: null });
  }
  if (awayMl) {
    list.push({ market: 'Match Result (1X2)', selection: 'Away Win', odds: awayMl, oddsSource: providerName, estimatedProbability: 0.35, modelEdge: null });
  }

  const line = Number(oddsObj?.overUnder ?? 2.5);
  const overOdds = americanToDecimal(oddsObj?.total?.over?.close?.odds ?? oddsObj?.total?.over?.open?.odds);
  const underOdds = americanToDecimal(oddsObj?.total?.under?.close?.odds ?? oddsObj?.total?.under?.open?.odds);

  if (overOdds && Math.abs(line - 2.5) < 0.01) {
    list.push({ market: 'Over/Under Goals', selection: 'Over 2.5 Goals', odds: overOdds, oddsSource: providerName, estimatedProbability: 0.5, modelEdge: null });
  }
  if (underOdds && Math.abs(line - 2.5) < 0.01) {
    list.push({ market: 'Over/Under Goals', selection: 'Under 2.5 Goals', odds: underOdds, oddsSource: providerName, estimatedProbability: 0.5, modelEdge: null });
  }
  if (overOdds && Math.abs(line - 1.5) < 0.01) {
    list.push({ market: 'Over/Under Goals', selection: 'Over 1.5 Goals', odds: overOdds, oddsSource: providerName, estimatedProbability: 0.65, modelEdge: null });
  }

  // Compute implied double chance odds approximations only when all three 1X2 verified odds exist
  if (homeMl && drawMl && awayMl) {
    const raw1X = 1 / homeMl + 1 / drawMl;
    const rawX2 = 1 / awayMl + 1 / drawMl;
    // Remove small overround margin conservatively (no boosted odds)
    if (raw1X > 0.05 && raw1X < 1.15) {
      list.push({
        market: 'Double Chance',
        selection: 'Home or Draw (1X)',
        odds: Number(Math.max(1.05, 1 / (raw1X * 1.03)).toFixed(2)),
        oddsSource: `${providerName} (derived 1X2)`,
        estimatedProbability: 0.65,
        modelEdge: null,
      });
    }
    if (rawX2 > 0.05 && rawX2 < 1.15) {
      list.push({
        market: 'Double Chance',
        selection: 'Away or Draw (X2)',
        odds: Number(Math.max(1.05, 1 / (rawX2 * 1.03)).toFixed(2)),
        oddsSource: `${providerName} (derived 1X2)`,
        estimatedProbability: 0.6,
        modelEdge: null,
      });
    }
  }

  return list;
}

function buildSnapshot(comp: any, standing: StandingEntry | undefined): TeamMatchSnapshot {
  const team = comp?.team ?? {};
  const name = String(team.displayName || team.name || 'Team');
  return {
    name,
    shortCode: String(team.abbreviation || safeShortCode(name)).slice(0, 4).toUpperCase(),
    formLast5: typeof comp?.form === 'string' && comp.form.length > 0 ? comp.form : undefined,
    goalsScoredPerGame: standing?.goalsScoredPerGame ?? null,
    goalsConcededPerGame: standing?.goalsConcededPerGame ?? null,
    xGFor: null,
    xGAgainst: null,
    leaguePosition: standing?.rank ?? null,
    eloEstimate: standing?.eloEstimate ?? null,
    injuries: [],
    suspensions: [],
    expectedFormation: null,
  };
}

function pickBestSelection(
  markets: MarketOption[],
  homeTeam: string,
  awayTeam: string,
  homeStand?: StandingEntry,
  awayStand?: StandingEntry
): MarketOption | null {
  if (!markets.length) return null;
  // Prefer high-probability, well-priced markets for single predictions
  const scored = markets
    .filter((m) =>
      ['Home Win', 'Away Win', 'Draw', 'Home or Draw (1X)', 'Away or Draw (X2)', 'Over 1.5 Goals', 'Over 2.5 Goals', 'Under 2.5 Goals', 'BTTS Yes'].includes(
        m.selection
      )
    )
    .map((m) => {
      const edgeBonus = m.modelEdge !== null ? Math.max(-0.08, Math.min(0.12, m.modelEdge)) : 0;
      const oddsBonus = m.odds && m.odds >= 1.35 && m.odds <= 3.1 ? 0.06 : m.odds ? 0.02 : 0;
      return { m, rank: m.estimatedProbability + edgeBonus * 0.9 + oddsBonus };
    })
    .sort((a, b) => b.rank - a.rank);

  const chosen = scored[0]?.m ?? markets[0];
  if (homeStand && awayStand && !chosen) return null;
  void homeTeam;
  void awayTeam;
  return chosen;
}

function mapEventToFixture(
  event: any,
  league: LeagueDef,
  standings: Map<string, StandingEntry>
): FixturePrediction | null {
  const comp = event?.competitions?.[0];
  if (!comp) return null;
  const competitors: any[] = comp.competitors ?? [];
  const home = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
  const away = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
  if (!home || !away) return null;

  const homeTeam = String(home.team?.displayName || home.team?.name || '').trim();
  const awayTeam = String(away.team?.displayName || away.team?.name || '').trim();
  if (!homeTeam || !awayTeam) return null;

  const homeId = String(home.team?.id || '');
  const awayId = String(away.team?.id || '');
  const homeStanding = standings.get(`${league.slug}:${homeId}`) ?? standings.get(`name:${homeTeam.toLowerCase()}`);
  const awayStanding = standings.get(`${league.slug}:${awayId}`) ?? standings.get(`name:${awayTeam.toLowerCase()}`);

  const homeSnapshot = buildSnapshot(home, homeStanding);
  const awaySnapshot = buildSnapshot(away, awayStanding);

  const poisson = computePoissonModel(homeSnapshot, awaySnapshot);

  const rawOdds = Array.isArray(comp.odds) && comp.odds[0] ? comp.odds[0] : null;
  const providerName = String(rawOdds?.provider?.displayName || rawOdds?.provider?.name || 'DraftKings');
  const espnOdds = buildOddsOptionsFromEspn(rawOdds, providerName);
  const availableMarkets = buildMarketOptions(poisson, espnOdds);

  const status = mapEspnStatus(comp.status?.type);
  const score =
    status === 'live' || status === 'completed'
      ? `${home.score ?? '0'}-${away.score ?? '0'}`
      : null;

  const hasStandingData = Boolean(homeStanding && homeStanding.played >= 3 && awayStanding && awayStanding.played >= 3);
  const dataReliability: FixturePrediction['dataReliability'] = hasStandingData
    ? rawOdds
      ? 'Strong'
      : 'Moderate'
    : homeStanding || awayStanding
    ? 'Limited'
    : 'Insufficient';

  const bestPick = pickBestSelection(availableMarkets, homeTeam, awayTeam, homeStanding, awayStanding);
  const estimatedProbability = bestPick ? Number((bestPick.estimatedProbability * 100).toFixed(1)) : null;
  const confidence = deriveConfidence(estimatedProbability, dataReliability);

  const supportingStats: string[] = [];
  if (homeStanding) {
    supportingStats.push(
      `${homeTeam}: #${homeStanding.rank ?? '-'} (${homeStanding.points ?? 0} pts in ${homeStanding.played} gp, ${homeStanding.goalsFor} GF / ${homeStanding.goalsAgainst} GA)`
    );
  }
  if (awayStanding) {
    supportingStats.push(
      `${awayTeam}: #${awayStanding.rank ?? '-'} (${awayStanding.points ?? 0} pts in ${awayStanding.played} gp, ${awayStanding.goalsFor} GF / ${awayStanding.goalsAgainst} GA)`
    );
  }
  if (homeSnapshot.formLast5) {
    supportingStats.push(`${homeTeam} recent form: ${homeSnapshot.formLast5}`);
  }
  if (awaySnapshot.formLast5) {
    supportingStats.push(`${awayTeam} recent form: ${awaySnapshot.formLast5}`);
  }

  const reasons: string[] = [];
  if (poisson && bestPick) {
    reasons.push(
      `Poisson model projects ${poisson.expectedHomeGoals.toFixed(2)} – ${poisson.expectedAwayGoals.toFixed(2)} expected goals, giving ${bestPick.selection} an estimated ${estimatedProbability}% probability.`
    );
  }
  if (bestPick?.modelEdge !== null && bestPick?.modelEdge !== undefined && bestPick.odds) {
    const edgePct = (bestPick.modelEdge * 100).toFixed(1);
    reasons.push(
      `At ${bestPick.odds.toFixed(2)} (${bestPick.oddsSource || providerName}), model edge vs implied probability is ${Number(edgePct) > 0 ? '+' : ''}${edgePct}%.`
    );
  }
  if (!reasons.length) {
    reasons.push('Live fixture verified from official schedule feed; season sample stats are currently limited.');
  }

  const riskFactors: string[] = [];
  if (poisson && Math.abs(poisson.homeWinProb - poisson.awayWinProb) < 0.14) {
    riskFactors.push('Narrow strength gap between both teams increases draw and upset variance.');
  }
  if (homeStanding && homeStanding.played < 8) {
    riskFactors.push('Early/short sample of league matches reduces statistical precision.');
  }
  if (!rawOdds) {
    riskFactors.push('No live bookmaker price returned in the public feed for this fixture.');
  }
  if (!riskFactors.length) {
    riskFactors.push('Pre-match model uses goals-per-game rates without live confirmed starting lineups.');
  }

  const espnEventUrl = sanitizeHttpUrl(event?.links?.[0]?.href) || `https://www.espn.com/soccer/scoreboard/_/league/${league.slug}`;
  const citations: SourceCitation[] = [
    { title: `ESPN ${league.name}`, url: espnEventUrl },
  ];

  const eventDate = typeof event.date === 'string' ? event.date.slice(0, 10) : '';

  return {
    id: `espn-${league.slug}-${event.id}`,
    homeTeam,
    awayTeam,
    homeCode: homeSnapshot.shortCode,
    awayCode: awaySnapshot.shortCode,
    homeLogo: sanitizeHttpUrl(home.team?.logo),
    awayLogo: sanitizeHttpUrl(away.team?.logo),
    competition: league.name,
    country: league.country,
    date: eventDate,
    kickoffTime: formatUtcKickoff(event.date),
    status,
    score,
    venue: comp.venue?.fullName ? String(comp.venue.fullName) : null,
    dataReliability,
    selectedMarket: bestPick?.selection || 'Insufficient Data',
    selectedOdds: bestPick?.odds ?? null,
    oddsVerified: Boolean(bestPick?.odds && rawOdds),
    oddsProvider: bestPick?.oddsSource || (rawOdds ? providerName : null),
    estimatedProbability,
    confidence,
    supportingStats,
    reasons,
    riskFactors,
    availableMarkets,
    poisson,
    homeSnapshot,
    awaySnapshot,
    headToHeadSummary: null,
    dataSource: rawOdds ? `ESPN Public API · ${providerName} Odds` : 'ESPN Public Football API',
    lastUpdated: new Date().toISOString(),
    citations,
  };
}

export async function fetchLiveFixtures(dateIso: string, leagueLabel = 'All'): Promise<FixturesResponse> {
  const leagues = findLeagueByLabel(leagueLabel);
  const yyyymmdd = dateIso.replace(/-/g, '');
  const standings = await fetchAllStandingsMap();

  const leagueResults = await Promise.allSettled(
    leagues.map(async (lg) => {
      // First query exact requested date
      let sb = await fetchJsonCached<any>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/scoreboard?dates=${yyyymmdd}`,
        3 * 60_000
      );
      let usedFallbackSlate = false;
      if (!sb?.events?.length) {
        // Fallback to active current scoreboard slate if quiet on exact date
        sb = await fetchJsonCached<any>(
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/scoreboard`,
          3 * 60_000
        );
        usedFallbackSlate = Boolean(sb?.events?.length);
      }
      const events: any[] = sb?.events ?? [];
      return { lg, events, usedFallbackSlate };
    })
  );

  const fixtures: FixturePrediction[] = [];
  const usedFallbackLeagues = new Set<string>();
  const compSet = new Set<string>();
  const sourcesMap = new Map<string, SourceCitation>();

  for (const res of leagueResults) {
    if (res.status !== 'fulfilled') continue;
    const { lg, events, usedFallbackSlate } = res.value;
    if (usedFallbackSlate && events.length > 0) usedFallbackLeagues.add(lg.name);
    if (events.length > 0) {
      sourcesMap.set(lg.slug, {
        title: `ESPN ${lg.name}`,
        url: `https://www.espn.com/soccer/scoreboard/_/league/${lg.slug}`,
      });
    }
    for (const ev of events) {
      const mapped = mapEventToFixture(ev, lg, standings);
      if (mapped) {
        fixtures.push(mapped);
        compSet.add(mapped.competition);
      }
    }
  }

  // Sort: upcoming/live with verified odds first, then by league priority and kickoff time
  fixtures.sort((a, b) => {
    const statusWeight = (s: FixturePrediction['status']) =>
      s === 'live' ? 0 : s === 'upcoming' ? 1 : s === 'postponed' ? 3 : 2;
    const sw = statusWeight(a.status) - statusWeight(b.status);
    if (sw !== 0) return sw;
    const ow = (b.oddsVerified ? 1 : 0) - (a.oddsVerified ? 1 : 0);
    if (ow !== 0) return ow;
    return `${a.date} ${a.kickoffTime}`.localeCompare(`${b.date} ${b.kickoffTime}`);
  });

  const oddsCount = fixtures.filter((f) => f.oddsVerified).length;
  const fallbackNote =
    usedFallbackLeagues.size > 0
      ? ` Some quiet leagues returned their active current matchday slate (${Array.from(usedFallbackLeagues).slice(0, 3).join(', ')}).`
      : '';

  return {
    date: dateIso,
    league: leagueLabel || 'All',
    fixtures,
    availableCompetitions: Array.from(compSet),
    sourceMode: 'live-api',
    lastUpdated: new Date().toISOString(),
    coverageNote:
      fixtures.length > 0
        ? `Loaded ${fixtures.length} real matches directly from live public football feeds (${oddsCount} with live DraftKings decimal odds).${fallbackNote}`
        : `No live matches returned for ${dateIso} (${leagueLabel}). Try "All" competitions or another date.`,
    sources: Array.from(sourcesMap.values()).slice(0, 8),
  };
}

export async function fetchLiveWeeklyPools(referenceDate: string): Promise<WeeklyPoolsResponse> {
  const poolLeagues = SUPPORTED_LEAGUES.filter((l) => l.poolsRelevant);
  const standings = await fetchAllStandingsMap();

  // Build 4-day forward/current window so the official UK/Scottish weekend & midweek coupon is ALWAYS full
  const dates: string[] = [];
  const base = new Date(`${referenceDate}T12:00:00Z`);
  for (let offset = -1; offset <= 5; offset++) {
    const d = new Date(base.getTime() + offset * 86_400_000);
    dates.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
  }

  const collected = new Map<string, FixturePrediction>();

  // Fetch default active scoreboard + next few days per UK/Scottish pools league
  await Promise.allSettled(
    poolLeagues.map(async (lg) => {
      const urls = [
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/scoreboard`,
        ...dates.slice(1, 5).map((d) => `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/scoreboard?dates=${d}`),
      ];
      const pages = await Promise.allSettled(urls.map((u) => fetchJsonCached<any>(u, 5 * 60_000)));
      for (const p of pages) {
        if (p.status !== 'fulfilled' || !p.value?.events) continue;
        for (const ev of p.value.events) {
          const mapped = mapEventToFixture(ev, lg, standings);
          if (mapped && !collected.has(mapped.id)) {
            collected.set(mapped.id, mapped);
          }
        }
      }
    })
  );

  // Order coupon cleanly: Premier League, Championship, League One, League Two, Scottish Premiership
  const orderIndex = (comp: string) => {
    const i = poolLeagues.findIndex((l) => l.name === comp);
    return i === -1 ? 99 : i;
  };

  const allCouponFixtures = Array.from(collected.values())
    .sort((a, b) => {
      const oi = orderIndex(a.competition) - orderIndex(b.competition);
      if (oi !== 0) return oi;
      return `${a.date} ${a.kickoffTime}`.localeCompare(`${b.date} ${b.kickoffTime}`);
    })
    .slice(0, 49); // classic 49-match UK pools coupon scale

  const poolFixtures: PoolFixture[] = allCouponFixtures.map((f, idx) => {
    const p = f.poisson;
    let prediction: PoolFixture['prediction'] = '1X';
    let predictionLabel = 'Home / Draw';
    let category: PoolFixture['category'] = 'Alternative';
    let estProb: number | null = f.estimatedProbability;

    if (p) {
      const h = p.homeWinProb;
      const d = p.drawProb;
      const a = p.awayWinProb;
      if (d >= 0.285 && Math.abs(h - a) <= 0.14) {
        prediction = 'X';
        predictionLabel = 'Draw Candidate';
        category = 'Potential Draw';
        estProb = Number((d * 100).toFixed(1));
      } else if (h >= 0.50) {
        prediction = '1';
        predictionLabel = 'Home Win';
        category = 'Strong Home';
        estProb = Number((h * 100).toFixed(1));
      } else if (a >= 0.44) {
        prediction = '2';
        predictionLabel = 'Away Win';
        category = 'Away Selection';
        estProb = Number((a * 100).toFixed(1));
      } else if (h >= a) {
        prediction = '1X';
        predictionLabel = 'Home / Draw';
        category = 'Alternative';
        estProb = Number(((h + d) * 100).toFixed(1));
      } else {
        prediction = 'X2';
        predictionLabel = 'Away / Draw';
        category = 'Alternative';
        estProb = Number(((a + d) * 100).toFixed(1));
      }
    }

    let officialResult: string | null = null;
    let outcome: PoolFixture['outcome'] = null;
    let correct: boolean | null = null;
    if (f.status === 'completed' && f.score) {
      officialResult = f.score;
      const [hg, ag] = f.score.split('-').map(Number);
      if (Number.isFinite(hg) && Number.isFinite(ag)) {
        outcome = hg > ag ? '1' : hg === ag ? 'X' : '2';
        correct = prediction.includes(outcome);
      }
    }

    const hStand = f.homeSnapshot;
    const aStand = f.awaySnapshot;
    const statsNote =
      hStand?.goalsScoredPerGame != null && aStand?.goalsScoredPerGame != null
        ? `Avg goals: ${f.homeTeam} ${hStand.goalsScoredPerGame}/${hStand.goalsConcededPerGame ?? '-'} vs ${f.awayTeam} ${aStand.goalsScoredPerGame}/${aStand.goalsConcededPerGame ?? '-'}`
        : f.supportingStats[0] || 'Official fixture verified; awaiting expanded season metrics.';

    const h2hNote =
      p
        ? `Poisson projection ${p.expectedHomeGoals.toFixed(2)} – ${p.expectedAwayGoals.toFixed(2)} (1: ${Math.round(p.homeWinProb * 100)}% · X: ${Math.round(p.drawProb * 100)}% · 2: ${Math.round(p.awayWinProb * 100)}%)`
        : 'Limited scoring sample available.';

    return {
      fixtureNumber: idx + 1,
      homeTeam: f.homeTeam,
      awayTeam: f.awayTeam,
      competition: f.competition,
      kickoff: `${f.date} · ${f.kickoffTime}`,
      prediction,
      predictionLabel,
      category,
      confidence: f.confidence,
      estimatedProb: estProb,
      h2hNote,
      statsNote,
      officialResult,
      outcome,
      correct,
    };
  });

  const settled = poolFixtures.filter((p) => p.outcome !== null);
  const correctCount = settled.filter((p) => p.correct === true).length;

  // Compute readable ISO week number
  const dt = new Date(`${referenceDate}T12:00:00Z`);
  const firstDay = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil((((dt.getTime() - firstDay.getTime()) / 86_400_000) + firstDay.getUTCDay() + 1) / 7);

  return {
    provider: 'Official UK & Scottish League Coupon (via ESPN Public Feed)',
    weekLabel: `Week ${weekNum} Coupon · ${referenceDate}`,
    season: '2026/27',
    fixtures: poolFixtures,
    summary: {
      total: poolFixtures.length,
      strongHomes: poolFixtures.filter((p) => p.category === 'Strong Home').length,
      potentialDraws: poolFixtures.filter((p) => p.category === 'Potential Draw').length,
      awaySelections: poolFixtures.filter((p) => p.category === 'Away Selection').length,
      settledCount: settled.length,
      correctCount,
      accuracyPct: settled.length > 0 ? Number(((correctCount / settled.length) * 100).toFixed(1)) : null,
    },
    resultsAvailable: settled.length > 0,
    coverageNote:
      poolFixtures.length > 0
        ? `Loaded ${poolFixtures.length} live coupon fixtures across Premier League, Championship, League One, League Two & Scottish Premiership. Predictions generated by Dixon-Coles Poisson modeling on real season standings.`
        : 'No UK/Scottish league fixtures were found in the current window.',
    lastUpdated: new Date().toISOString(),
    sources: poolLeagues.map((l) => ({
      title: `ESPN ${l.name}`,
      url: `https://www.espn.com/soccer/scoreboard/_/league/${l.slug}`,
    })),
  };
}

function classifyNewsCategory(text: string): NewsItem['category'] {
  const t = text.toLowerCase();
  if (/injur|sidelined|ruled out|hamstring|knee|ankle|fitness|scan/.test(t)) return 'Injuries';
  if (/suspend|ban|red card/.test(t)) return 'Suspensions';
  if (/transfer|rumor|rumour|sign|bid|deal|loan|contract|target/.test(t)) return 'Transfers';
  if (/sack|appoint|manager|coach|boss|head coach|resign/.test(t)) return 'Managerial';
  if (/lineup|xi|formation|tactic/.test(t)) return 'Tactics';
  if (/squad|call-up|return/.test(t)) return 'Squad Update';
  if (/win|beat|draw|defeat|streak|form/.test(t)) return 'Team Form';
  return 'League';
}

function classifyVerification(headline: string): NewsItem['verification'] {
  const h = headline.toLowerCase();
  if (/rumor|rumour|linked|reportedly|eyes |could |unlikely|set to|chasing|targets/.test(h)) return 'Rumour';
  if (/report|sources|claims|expects/.test(h)) return 'Report';
  return 'Confirmed';
}

export async function fetchLiveNews(leagueLabel = 'Latest'): Promise<NewsResponse> {
  const targetLeagues =
    leagueLabel === 'Latest' || leagueLabel === 'All' || leagueLabel === 'Other'
      ? SUPPORTED_LEAGUES.slice(0, 6)
      : findLeagueByLabel(leagueLabel);

  const settled = await Promise.allSettled(
    targetLeagues.map(async (lg) => {
      const json = await fetchJsonCached<any>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/news?limit=8`,
        10 * 60_000
      );
      return { lg, articles: Array.isArray(json?.articles) ? json.articles : [] };
    })
  );

  const seen = new Set<string>();
  const items: NewsItem[] = [];
  const sourcesMap = new Map<string, SourceCitation>();

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { lg, articles } = res.value;
    if (articles.length) {
      sourcesMap.set(lg.slug, {
        title: `ESPN ${lg.name} News`,
        url: `https://www.espn.com/soccer/league/_/name/${lg.slug}`,
      });
    }
    for (const a of articles) {
      const headline = String(a?.headline || '').trim();
      if (!headline || seen.has(headline.toLowerCase())) continue;
      seen.add(headline.toLowerCase());
      const desc = String(a?.description || '');
      const pubUrl = sanitizeHttpUrl(a?.links?.web?.href);
      items.push({
        id: `espn-news-${lg.slug}-${a.id || items.length}`,
        headline,
        summary: desc,
        team: a?.categories?.find((c: any) => c.type === 'team')?.description || lg.name,
        league: lg.name,
        category: classifyNewsCategory(`${headline} ${desc}`),
        source: String(a?.byline || 'ESPN FC'),
        publishedAt: typeof a?.published === 'string' ? a.published.slice(0, 10) : '',
        url: pubUrl,
        verification: classifyVerification(headline),
      });
    }
  }

  items.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return {
    league: leagueLabel || 'Latest',
    items: items.slice(0, 18),
    lastUpdated: new Date().toISOString(),
    coverageNote:
      items.length > 0
        ? `Live football journalism loaded directly from ESPN FC feeds across ${targetLeagues.length} competition(s). Rumours are tagged separately from confirmed reports.`
        : 'No news articles returned from the live feed right now.',
    sources: Array.from(sourcesMap.values()).slice(0, 6),
  };
}

export async function findTeamAcrossLeagues(queryName: string): Promise<{
  league: LeagueDef;
  teamId: string;
  teamName: string;
  shortName: string;
  logo: string | null;
  venue: string | null;
} | null> {
  const results = await Promise.allSettled(
    SUPPORTED_LEAGUES.map(async (lg) => {
      const json = await fetchJsonCached<any>(
        `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.slug}/teams?limit=50`,
        60 * 60_000
      );
      const list: any[] = json?.sports?.[0]?.leagues?.[0]?.teams ?? [];
      return { lg, list };
    })
  );

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    const { lg, list } = res.value;
    const match = list.find((wrap) => {
      const t = wrap?.team;
      return (
        t &&
        (teamNamesMatch(String(t.displayName || ''), queryName) ||
          teamNamesMatch(String(t.shortDisplayName || ''), queryName) ||
          String(t.abbreviation || '').toLowerCase() === queryName.toLowerCase().trim())
      );
    });
    if (match?.team) {
      const t = match.team;
      return {
        league: lg,
        teamId: String(t.id),
        teamName: String(t.displayName || t.name),
        shortName: String(t.abbreviation || safeShortCode(t.displayName || queryName)),
        logo: sanitizeHttpUrl(t.logos?.[0]?.href),
        venue: null,
      };
    }
  }
  return null;
}

export async function fetchLiveTeamAnalysis(teamName: string): Promise<TeamAnalysis | null> {
  const found = await findTeamAcrossLeagues(teamName);
  if (!found) return null;

  const [standingsList, scheduleJson, newsJson] = await Promise.all([
    fetchLeagueStandings(found.league),
    fetchJsonCached<any>(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${found.league.slug}/teams/${found.teamId}/schedule`,
      10 * 60_000
    ),
    fetchJsonCached<any>(
      `https://site.api.espn.com/apis/site/v2/sports/soccer/${found.league.slug}/news?limit=15`,
      10 * 60_000
    ),
  ]);

  const st = standingsList.find((s) => s.teamId === found.teamId);
  const rawEvents: any[] = scheduleJson?.events ?? [];
  const completed = rawEvents
    .filter((e) => e?.competitions?.[0]?.status?.type?.completed)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  let homeW = 0, homeD = 0, homeL = 0;
  let awayW = 0, awayD = 0, awayL = 0;
  let cleanSheets = 0, btts = 0, o15 = 0, o25 = 0;

  const parsedResults: TeamMatchResult[] = completed.map((e) => {
    const comp = e.competitions[0];
    const me = comp.competitors.find((c: any) => String(c.team?.id) === found.teamId);
    const opp = comp.competitors.find((c: any) => String(c.team?.id) !== found.teamId);
    const isHome = me?.homeAway === 'home';
    const myGoals = Number(me?.score?.value ?? me?.score ?? 0);
    const oppGoals = Number(opp?.score?.value ?? opp?.score ?? 0);
    const res: 'W' | 'D' | 'L' = myGoals > oppGoals ? 'W' : myGoals === oppGoals ? 'D' : 'L';
    if (isHome) {
      if (res === 'W') homeW++;
      else if (res === 'D') homeD++;
      else homeL++;
    } else {
      if (res === 'W') awayW++;
      else if (res === 'D') awayD++;
      else awayL++;
    }
    if (oppGoals === 0) cleanSheets++;
    if (myGoals > 0 && oppGoals > 0) btts++;
    if (myGoals + oppGoals >= 2) o15++;
    if (myGoals + oppGoals >= 3) o25++;

    return {
      date: typeof e.date === 'string' ? e.date.slice(0, 10) : '',
      opponent: String(opp?.team?.displayName || 'Opponent'),
      venue: isHome ? 'H' : 'A',
      score: `${myGoals}-${oppGoals}`,
      result: res,
      competition: found.league.name,
    };
  });

  const last5 = parsedResults.slice(0, 5);
  const last10 = parsedResults.slice(0, 10);
  const totalPlayed = completed.length || 1;
  const pct = (n: number) => Number(((n / totalPlayed) * 100).toFixed(1));

  let gf10 = 0, ga10 = 0;
  for (const r of last10) {
    const [a, b] = r.score.split('-').map(Number);
    gf10 += Number.isFinite(a) ? a : 0;
    ga10 += Number.isFinite(b) ? b : 0;
  }

  const clubNews = (Array.isArray(newsJson?.articles) ? newsJson.articles : [])
    .filter((a: any) =>
      `${a?.headline || ''} ${a?.description || ''}`.toLowerCase().includes(found.teamName.toLowerCase().split(' ')[0])
    )
    .slice(0, 4)
    .map((a: any) => ({
      headline: String(a.headline || ''),
      source: String(a.byline || 'ESPN FC'),
      date: typeof a.published === 'string' ? a.published.slice(0, 10) : '',
      url: sanitizeHttpUrl(a?.links?.web?.href),
    }));

  const clubUrl = `https://www.espn.com/soccer/team/_/id/${found.teamId}`;

  return {
    name: found.teamName,
    shortCode: found.shortName,
    logo: found.logo,
    league: found.league.name,
    country: found.league.country,
    stadium: found.venue,
    manager: null,
    leaguePosition: st?.rank ?? null,
    points: st?.points ?? null,
    played: st?.played ?? completed.length,
    formString: last5.map((m) => m.result).join(''),
    last5,
    last10Summary: {
      played: last10.length,
      won: last10.filter((m) => m.result === 'W').length,
      drawn: last10.filter((m) => m.result === 'D').length,
      lost: last10.filter((m) => m.result === 'L').length,
      goalsFor: gf10,
      goalsAgainst: ga10,
    },
    homeRecord: `W${homeW} D${homeD} L${homeL}`,
    awayRecord: `W${awayW} D${awayD} L${awayL}`,
    stats: {
      goalsScoredPerGame: st?.goalsScoredPerGame ?? null,
      goalsConcededPerGame: st?.goalsConcededPerGame ?? null,
      xGForPerGame: null,
      xGAgainstPerGame: null,
      cleanSheetPct: completed.length ? pct(cleanSheets) : null,
      bttsPct: completed.length ? pct(btts) : null,
      over15Pct: completed.length ? pct(o15) : null,
      over25Pct: completed.length ? pct(o25) : null,
      under25Pct: completed.length ? Number((100 - pct(o25)).toFixed(1)) : null,
    },
    injuries: [],
    suspensions: [],
    expectedFormation: null,
    recentNews: clubNews,
    tacticalNote: st
      ? `${found.teamName} sit #${st.rank ?? '-'} in ${found.league.name} with ${st.points ?? 0} points (${st.wins}W-${st.draws}D-${st.losses}L), averaging ${st.goalsScoredPerGame ?? '-'} goals scored and ${st.goalsConcededPerGame ?? '-'} conceded per match.`
      : `${found.teamName} profile retrieved from live public league records.`,
    lastUpdated: new Date().toISOString(),
    coverageNote: 'Live standings, schedule splits, and club journalism loaded directly from ESPN Public Football API.',
    sources: [
      { title: `ESPN ${found.teamName}`, url: clubUrl },
      { title: `ESPN ${found.league.name} Standings`, url: `https://www.espn.com/soccer/standings/_/league/${found.league.slug}` },
    ],
  };
}

export async function resolveUserFixturesLive(
  lines: Array<{ raw: string; userOdds: number | null }>,
  referenceDate: string
): Promise<{ fixtures: FixturePrediction[]; coverageNote: string; sources: SourceCitation[] }> {
  const standings = await fetchAllStandingsMap();
  const sourcesMap = new Map<string, SourceCitation>();
  const fixtures: FixturePrediction[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = line.raw.split(/\s+(?:vs\.?|v\.?|@|-|–)\s+/i).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) {
      fixtures.push({
        id: `user-${i}-${Date.now()}`,
        homeTeam: line.raw,
        awayTeam: 'Unresolved',
        homeCode: safeShortCode(line.raw),
        awayCode: 'TBD',
        competition: 'Unknown',
        date: referenceDate,
        kickoffTime: 'TBD',
        status: 'unknown',
        dataReliability: 'Insufficient',
        selectedMarket: 'Insufficient Data',
        selectedOdds: line.userOdds ?? null,
        oddsVerified: false,
        oddsProvider: line.userOdds ? 'User-supplied odds' : null,
        estimatedProbability: null,
        confidence: 'Insufficient Data',
        supportingStats: [],
        reasons: [],
        riskFactors: ['Could not parse two distinct club names from this line. Use "Team A vs Team B".'],
        availableMarkets: [],
        poisson: null,
        dataSource: 'User input',
        lastUpdated: new Date().toISOString(),
        citations: [],
        userEnteredOdds: line.userOdds,
        ambiguous: true,
        ambiguityNote: 'Expected format: "Home Team vs Away Team".',
      });
      continue;
    }

    const [homeQuery, awayQuery] = parts;
    const [homeMatch, awayMatch] = await Promise.all([
      findTeamAcrossLeagues(homeQuery),
      findTeamAcrossLeagues(awayQuery),
    ]);

    if (!homeMatch || !awayMatch) {
      fixtures.push({
        id: `user-${i}-${Date.now()}`,
        homeTeam: homeMatch?.teamName || homeQuery,
        awayTeam: awayMatch?.teamName || awayQuery,
        homeCode: homeMatch?.shortName || safeShortCode(homeQuery),
        awayCode: awayMatch?.shortName || safeShortCode(awayQuery),
        homeLogo: homeMatch?.logo ?? null,
        awayLogo: awayMatch?.logo ?? null,
        competition: homeMatch?.league.name || awayMatch?.league.name || 'Unverified Competition',
        date: referenceDate,
        kickoffTime: 'TBD',
        status: 'unknown',
        dataReliability: 'Insufficient',
        selectedMarket: 'Insufficient Data',
        selectedOdds: line.userOdds ?? null,
        oddsVerified: false,
        oddsProvider: line.userOdds ? 'User-supplied odds' : null,
        estimatedProbability: null,
        confidence: 'Insufficient Data',
        supportingStats: [],
        reasons: [],
        riskFactors: ['One or both clubs were not found in supported public league directories.'],
        availableMarkets: [],
        poisson: null,
        dataSource: 'ESPN Public API lookup',
        lastUpdated: new Date().toISOString(),
        citations: [],
        userEnteredOdds: line.userOdds,
        ambiguous: true,
        ambiguityNote: `Unmatched club: ${!homeMatch ? homeQuery : ''}${!homeMatch && !awayMatch ? ', ' : ''}${!awayMatch ? awayQuery : ''}. Check spelling or league support.`,
      });
      continue;
    }

    const hStand = standings.get(`${homeMatch.league.slug}:${homeMatch.teamId}`);
    const aStand = standings.get(`${awayMatch.league.slug}:${awayMatch.teamId}`);
    const hSnap: TeamMatchSnapshot = {
      name: homeMatch.teamName,
      shortCode: homeMatch.shortName,
      goalsScoredPerGame: hStand?.goalsScoredPerGame ?? null,
      goalsConcededPerGame: hStand?.goalsConcededPerGame ?? null,
      leaguePosition: hStand?.rank ?? null,
      eloEstimate: hStand?.eloEstimate ?? null,
    };
    const aSnap: TeamMatchSnapshot = {
      name: awayMatch.teamName,
      shortCode: awayMatch.shortName,
      goalsScoredPerGame: aStand?.goalsScoredPerGame ?? null,
      goalsConcededPerGame: aStand?.goalsConcededPerGame ?? null,
      leaguePosition: aStand?.rank ?? null,
      eloEstimate: aStand?.eloEstimate ?? null,
    };

    const poisson = computePoissonModel(hSnap, aSnap);
    const availableMarkets = buildMarketOptions(poisson, []);
    const best = pickBestSelection(availableMarkets, homeMatch.teamName, awayMatch.teamName, hStand, aStand);
    const prob = best ? Number((best.estimatedProbability * 100).toFixed(1)) : null;
    const reliability: FixturePrediction['dataReliability'] =
      hStand && aStand && hStand.played >= 4 && aStand.played >= 4 ? 'Strong' : 'Moderate';

    const compLabel =
      homeMatch.league.slug === awayMatch.league.slug
        ? homeMatch.league.name
        : `${homeMatch.league.name} vs ${awayMatch.league.name}`;

    const cite: SourceCitation = {
      title: `ESPN ${homeMatch.league.name}`,
      url: `https://www.espn.com/soccer/standings/_/league/${homeMatch.league.slug}`,
    };
    sourcesMap.set(cite.url, cite);

    fixtures.push({
      id: `user-${homeMatch.teamId}-${awayMatch.teamId}-${i}`,
      homeTeam: homeMatch.teamName,
      awayTeam: awayMatch.teamName,
      homeCode: homeMatch.shortName,
      awayCode: awayMatch.shortName,
      homeLogo: homeMatch.logo,
      awayLogo: awayMatch.logo,
      competition: compLabel,
      date: referenceDate,
      kickoffTime: 'Fixture Lookup',
      status: 'upcoming',
      dataReliability: reliability,
      selectedMarket: best?.selection || 'Insufficient Data',
      selectedOdds: line.userOdds ?? null,
      oddsVerified: false,
      oddsProvider: line.userOdds ? 'User-supplied odds' : null,
      estimatedProbability: prob,
      confidence: deriveConfidence(prob, reliability),
      supportingStats: [
        hStand ? `${homeMatch.teamName}: #${hStand.rank} (${hStand.points} pts, ${hStand.goalsScoredPerGame} GF/g, ${hStand.goalsConcededPerGame} GA/g)` : `${homeMatch.teamName}: league record limited`,
        aStand ? `${awayMatch.teamName}: #${aStand.rank} (${aStand.points} pts, ${aStand.goalsScoredPerGame} GF/g, ${aStand.goalsConcededPerGame} GA/g)` : `${awayMatch.teamName}: league record limited`,
      ],
      reasons: [
        poisson && best
          ? `Direct Dixon-Coles Poisson projection: ${poisson.expectedHomeGoals.toFixed(2)} – ${poisson.expectedAwayGoals.toFixed(2)} goals. ${best.selection} carries an estimated ${prob}% probability.`
          : 'Matched clubs in live league standings; scoring rates were insufficient for full projection.',
      ],
      riskFactors: [
        homeMatch.league.slug !== awayMatch.league.slug
          ? 'Cross-league pairing adjusts raw rates without head-to-head league normalization.'
          : 'Standings-based model does not account for late confirmed starting lineups.',
      ],
      availableMarkets,
      poisson,
      homeSnapshot: hSnap,
      awaySnapshot: aSnap,
      dataSource: 'ESPN Public Football API + Dixon-Coles Poisson Engine',
      lastUpdated: new Date().toISOString(),
      citations: [cite],
      userEnteredOdds: line.userOdds,
      ambiguous: false,
    });
  }

  return {
    fixtures,
    coverageNote: `Resolved ${fixtures.filter((f) => !f.ambiguous).length} of ${lines.length} fixture(s) directly against live league standings and scored via Dixon-Coles Poisson modeling.`,
    sources: Array.from(sourcesMap.values()),
  };
}
