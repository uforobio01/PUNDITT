import { GoogleGenAI } from '@google/genai';
import type {
  AiFactorAssessment,
  ConfidenceLevel,
  DeepAiMatchAnalysis,
  FixturePrediction,
  SourceCitation,
  WeatherSnapshot,
} from '../shared/types';
import { sanitizeHttpUrl } from './statsEngine';

const AI_MODEL = 'gemini-helium';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function wmoWeatherLabel(code: number | null): { label: string; impact: string } {
  if (code === null || !Number.isFinite(code)) {
    return { label: 'Conditions unavailable', impact: 'No verified pitch weather impact available.' };
  }
  if (code === 0) return { label: 'Clear sky', impact: 'Dry, fast pitch conditions favour accurate passing and normal tempo.' };
  if (code <= 3) return { label: 'Partly cloudy / overcast', impact: 'Neutral pitch conditions with minimal weather disruption.' };
  if (code <= 48) return { label: 'Fog / mist', impact: 'Reduced visibility may slightly slow early build-up and goalkeeper distribution.' };
  if (code <= 57) return { label: 'Light drizzle', impact: 'Slick surface speeds up ground passes and can increase long-shot skids.' };
  if (code <= 67) return { label: 'Rain', impact: 'Wet turf increases tackle variance, defensive slips, and aerial duels.' };
  if (code <= 77) return { label: 'Snow / sleet', impact: 'Heavy pitch conditions typically suppress passing tempo and goal volume.' };
  if (code <= 82) return { label: 'Rain showers', impact: 'Intermittent wet spells can disrupt rhythm and raise late-error risk.' };
  if (code <= 86) return { label: 'Snow showers', impact: 'Tricky footing reduces shot precision and lowers total expected goals.' };
  return { label: 'Thunderstorm / heavy weather', impact: 'Severe weather introduces high variance, set-piece chaos, and delay risk.' };
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'PUNDIT-Football-Intelligence/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchVenueWeather(
  venueName: string | null,
  city: string | null,
  country: string | null,
  matchDateIso: string,
  kickoffUtc: string
): Promise<WeatherSnapshot | null> {
  const queryName = (city || venueName || '').trim();
  if (!queryName) return null;

  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(queryName)}&count=3&format=json`;
  const geoData = await fetchJsonSafe<any>(geoUrl, 6000);
  const results: any[] = geoData?.results ?? [];
  if (!results.length) return null;

  const matchCountry = (country || '').toLowerCase();
  const best =
    results.find(
      (r) =>
        matchCountry &&
        (String(r.country || '').toLowerCase().includes(matchCountry) ||
          String(r.admin1 || '').toLowerCase().includes(matchCountry) ||
          (matchCountry === 'england' && String(r.country_code || '').toUpperCase() === 'GB') ||
          (matchCountry === 'scotland' && String(r.country_code || '').toUpperCase() === 'GB'))
    ) || results[0];

  const lat = Number(best?.latitude);
  const lon = Number(best?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(matchDateIso)
    ? matchDateIso
    : new Date().toISOString().slice(0, 10);

  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m,weather_code` +
    `&timezone=UTC&start_date=${safeDate}&end_date=${safeDate}`;

  const wData = await fetchJsonSafe<any>(weatherUrl, 6000);
  const times: string[] = wData?.hourly?.time ?? [];
  if (!times.length) return null;

  // Match kickoff hour (UTC) if available
  const hhMatch = kickoffUtc.match(/(\d{2}):\d{2}/);
  const targetHour = hhMatch ? Number(hhMatch[1]) : 15;
  const idx = Math.max(
    0,
    Math.min(
      times.length - 1,
      times.findIndex((t) => t.endsWith(`T${String(targetHour).padStart(2, '0')}:00`)) >= 0
        ? times.findIndex((t) => t.endsWith(`T${String(targetHour).padStart(2, '0')}:00`))
        : Math.min(targetHour, times.length - 1)
    )
  );

  const temperatureC =
    wData?.hourly?.temperature_2m?.[idx] !== undefined
      ? Number(wData.hourly.temperature_2m[idx])
      : null;
  const windSpeedKmh =
    wData?.hourly?.wind_speed_10m?.[idx] !== undefined
      ? Number(wData.hourly.wind_speed_10m[idx])
      : null;
  const precipitationMm =
    wData?.hourly?.precipitation?.[idx] !== undefined
      ? Number(wData.hourly.precipitation[idx])
      : null;
  const precipitationProbPct =
    wData?.hourly?.precipitation_probability?.[idx] !== undefined
      ? Number(wData.hourly.precipitation_probability[idx])
      : null;
  const weatherCode =
    wData?.hourly?.weather_code?.[idx] !== undefined
      ? Number(wData.hourly.weather_code[idx])
      : null;

  const { label, impact } = wmoWeatherLabel(weatherCode);
  const windNote =
    windSpeedKmh !== null && windSpeedKmh >= 30
      ? ` Strong wind (${Math.round(windSpeedKmh)} km/h) can disrupt crosses and long balls.`
      : '';

  return {
    venueName,
    city: String(best.name || city || ''),
    country: String(best.country || country || ''),
    temperatureC,
    windSpeedKmh,
    precipitationMm,
    precipitationProbPct,
    condition: label,
    pitchImpactNote: `${impact}${windNote}`,
    source: 'Open-Meteo Forecast API',
  };
}

function extractEspnIds(fixtureId: string): { leagueSlug: string; eventId: string } | null {
  const m = fixtureId.match(/^espn-([a-z0-9.]+)-(\d+)$/i);
  if (!m) return null;
  return { leagueSlug: m[1], eventId: m[2] };
}

function parseLastFiveSummary(raw: any): string[] {
  const events: any[] = Array.isArray(raw?.events) ? raw.events : [];
  return events.slice(0, 5).map((ev) => {
    const date = typeof ev?.gameDate === 'string' ? ev.gameDate.slice(0, 10) : typeof ev?.date === 'string' ? ev.date.slice(0, 10) : '';
    const opp = ev?.opponent?.displayName || ev?.opponent?.abbreviation || ev?.atVs || 'Opponent';
    const score = ev?.score || ev?.gameResult || '';
    const result = ev?.gameResult ? `[${ev.gameResult}] ` : '';
    return `${result}${date} vs ${opp}${score ? ` (${score})` : ''}`.trim();
  });
}

function parseH2H(summary: any): {
  summaryText: string | null;
  matches: Array<{ date: string; summary: string; score: string }>;
} {
  const series = Array.isArray(summary?.seasonseries) ? summary.seasonseries[0] : null;
  const summaryText = series?.summary ? String(series.summary) : null;
  const events: any[] = Array.isArray(series?.events) ? series.events : [];
  const matches = events.slice(0, 5).map((ev) => {
    const comps: any[] = Array.isArray(ev?.competitors) ? ev.competitors : [];
    const home = comps.find((c) => c.homeAway === 'home') || comps[0];
    const away = comps.find((c) => c.homeAway === 'away') || comps[1];
    const homeName = home?.team?.shortDisplayName || home?.team?.displayName || 'Home';
    const awayName = away?.team?.shortDisplayName || away?.team?.displayName || 'Away';
    const score =
      home?.score !== undefined && away?.score !== undefined
        ? `${home.score}-${away.score}`
        : ev?.statusType?.shortDetail || 'TBD';
    return {
      date: typeof ev?.date === 'string' ? ev.date.slice(0, 10) : '',
      summary: `${homeName} vs ${awayName}`,
      score,
    };
  });
  return { summaryText, matches };
}

function extractTextFromInteraction(interaction: any): string {
  if (!interaction) return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const outputs: any[] = Array.isArray(interaction.outputs) ? interaction.outputs : [];
  const parts: string[] = [];
  for (const out of outputs) {
    if (typeof out?.text === 'string') parts.push(out.text);
  }
  return parts.join('\n').trim();
}

function safeJsonParse(raw: string): any | null {
  try {
    return JSON.parse(raw);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

export async function runDeepAiMatchAnalysis(
  fixture: FixturePrediction
): Promise<DeepAiMatchAnalysis> {
  const sources: SourceCitation[] = [...fixture.citations];
  let refereeName: string | null = null;
  let venueName: string | null = fixture.venue || null;
  let venueCity: string | null = null;
  let venueCountry: string | null = fixture.country || null;
  let h2hSummary: string | null = fixture.headToHeadSummary || null;
  let h2hMatches: Array<{ date: string; summary: string; score: string }> = [];
  let homeLast5: string[] = [];
  let awayLast5: string[] = [];
  let injuryNotes: string[] = [];
  let summaryNews: string[] = [];

  const ids = extractEspnIds(fixture.id);
  if (ids) {
    const summaryUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/${ids.leagueSlug}/summary?event=${ids.eventId}`;
    const summary = await fetchJsonSafe<any>(summaryUrl, 8000);
    if (summary) {
      sources.push({
        title: `ESPN Match Summary`,
        url: `https://www.espn.com/soccer/match/_/gameId/${ids.eventId}`,
      });

      // Venue details
      const venue = summary.gameInfo?.venue;
      if (venue?.fullName) venueName = String(venue.fullName);
      if (venue?.address?.city) venueCity = String(venue.address.city);
      if (venue?.address?.country) venueCountry = String(venue.address.country);

      // Referee / officials
      const officials: any[] =
        summary.gameInfo?.officials ??
        summary.header?.competitions?.[0]?.officials ??
        [];
      if (Array.isArray(officials) && officials.length > 0) {
        const ref =
          officials.find((o) => String(o?.position?.name || o?.role || '').toLowerCase().includes('ref')) ||
          officials[0];
        if (ref?.displayName || ref?.fullName) {
          refereeName = String(ref.displayName || ref.fullName);
        }
      }

      // H2H
      const h2h = parseH2H(summary);
      if (h2h.summaryText) h2hSummary = h2h.summaryText;
      h2hMatches = h2h.matches;

      // Last 5 games per team
      const lastFive: any[] = Array.isArray(summary.lastFiveGames) ? summary.lastFiveGames : [];
      if (lastFive[0]) homeLast5 = parseLastFiveSummary(lastFive[0]);
      if (lastFive[1]) awayLast5 = parseLastFiveSummary(lastFive[1]);

      // Match preview news / absences
      const newsArr: any[] = Array.isArray(summary.news?.articles) ? summary.news.articles : [];
      summaryNews = newsArr.slice(0, 3).map((n) => String(n?.headline || '')).filter(Boolean);

      const injuries: any[] = Array.isArray(summary.injuries) ? summary.injuries : [];
      for (const teamInj of injuries.slice(0, 2)) {
        const tName = teamInj?.team?.displayName || '';
        const items: any[] = Array.isArray(teamInj?.injuries) ? teamInj.injuries : [];
        for (const it of items.slice(0, 4)) {
          if (it?.athlete?.displayName) {
            injuryNotes.push(`${tName}: ${it.athlete.displayName} (${it.status || 'Doubtful'})`);
          }
        }
      }
    }
  }

  // Real Open-Meteo venue weather forecast
  const weather = await fetchVenueWeather(
    venueName,
    venueCity,
    venueCountry,
    fixture.date,
    fixture.kickoffTime
  );
  if (weather) {
    sources.push({
      title: 'Open-Meteo Weather',
      url: 'https://open-meteo.com/',
    });
  }

  const refereeNote = refereeName
    ? `Assigned official: ${refereeName}. Factor in match tempo, foul tolerance, and card/penalty discipline when assessing bookings or tight lines.`
    : 'Official match referee has not yet been publicly released in the live feed for this fixture. Avoid referee-dependent card/penalty assumptions until lineups confirm.';

  // Build real multi-factor context brief for Gemini
  const contextBrief = [
    `MATCH: ${fixture.homeTeam} vs ${fixture.awayTeam}`,
    `COMPETITION: ${fixture.competition} (${fixture.country || 'International'})`,
    `DATE & KICKOFF: ${fixture.date} ${fixture.kickoffTime} | Status: ${fixture.status}`,
    `VENUE: ${venueName || 'TBD'}${venueCity ? `, ${venueCity}` : ''}${venueCountry ? `, ${venueCountry}` : ''}`,
    `STANDINGS & SEASON STATS: ${fixture.supportingStats.join(' | ') || 'Limited season table data'}`,
    `HOME LAST 5 FORM: ${fixture.homeSnapshot?.formLast5 || 'N/A'} | ${homeLast5.join('; ') || 'No match log returned'}`,
    `AWAY LAST 5 FORM: ${fixture.awaySnapshot?.formLast5 || 'N/A'} | ${awayLast5.join('; ') || 'No match log returned'}`,
    `HEAD-TO-HEAD PATTERN: ${h2hSummary || 'No H2H series summary'} | Recent: ${h2hMatches.map((m) => `${m.date} ${m.summary} (${m.score})`).join('; ') || 'None returned'}`,
    `REFEREE / OFFICIAL: ${refereeName || 'Not yet published'}`,
    `WEATHER & PITCH: ${
      weather
        ? `${weather.condition}, ${weather.temperatureC ?? 'N/A'}°C, wind ${weather.windSpeedKmh ?? 'N/A'} km/h, rain prob ${weather.precipitationProbPct ?? 'N/A'}% (${weather.pitchImpactNote})`
        : 'Unavailable for this venue'
    }`,
    `POISSON MODEL: ${
      fixture.poisson
        ? `xG proxy ${fixture.poisson.expectedHomeGoals.toFixed(2)} - ${fixture.poisson.expectedAwayGoals.toFixed(2)} | 1X2: ${Math.round(fixture.poisson.homeWinProb * 100)}%/${Math.round(fixture.poisson.drawProb * 100)}%/${Math.round(fixture.poisson.awayWinProb * 100)}% | O1.5: ${Math.round(fixture.poisson.over15Prob * 100)}% | O2.5: ${Math.round(fixture.poisson.over25Prob * 100)}% | BTTS: ${Math.round(fixture.poisson.bttsYesProb * 100)}%`
        : 'Unavailable'
    }`,
    `MARKET ODDS: ${
      fixture.availableMarkets
        .slice(0, 6)
        .map((m) => `${m.selection} @ ${m.odds ?? 'N/A'} (model ${Math.round(m.estimatedProbability * 100)}%)`)
        .join(' | ') || 'No bookmaker odds'
    }`,
    `INJURIES / ABSENCES: ${injuryNotes.join('; ') || 'No confirmed injury sheet in public summary'}`,
    `RELATED HEADLINES: ${summaryNews.join(' | ') || 'None returned'}`,
  ].join('\n');

  const baseProb = fixture.estimatedProbability ?? 50;
  let aiResult: any = null;

  try {
    const ai = getAiClient();
    const prompt = `You are PUNDIT's senior multi-factor football prediction AI model.
Analyze ONLY the retrieved match context below. Never invent facts, referees, injuries, or past results that are not in the data.
Evaluate ALL six factors:
1. Form & Momentum
2. League Standing (table position, points, goals for/against, pressure)
3. Head-to-Head Patterns
4. Referee Profile (if unavailable, state clearly that officials are pending publication)
5. Weather & Pitch (wind, rain, temperature effect on goals/tempo)
6. Statistical Model (Poisson xG proxy & market odds value)

Return STRICT valid JSON only (no markdown fences) with this exact shape:
{
  "aiPrimaryPick": "short market pick, e.g. Home or Draw (1X) or Over 1.5 Goals",
  "aiAlternativeAngle": "secondary safer or value angle",
  "aiAdjustedProbability": 64,
  "aiConfidence": "High" | "Moderate" | "Low",
  "riskRating": "Moderate" | "Elevated" | "High",
  "tacticalSummary": "3-4 crisp sentences integrating form, table standing, H2H, weather, referee, and odds",
  "factors": [
    { "factor": "Form & Momentum", "impact": "Positive" | "Neutral" | "Caution" | "Limited Data", "summary": "concise note" },
    { "factor": "League Standing", "impact": "Positive" | "Neutral" | "Caution" | "Limited Data", "summary": "concise note" },
    { "factor": "Head-to-Head Patterns", "impact": "Positive" | "Neutral" | "Caution" | "Limited Data", "summary": "concise note" },
    { "factor": "Referee Profile", "impact": "Positive" | "Neutral" | "Caution" | "Limited Data", "summary": "concise note" },
    { "factor": "Weather & Pitch", "impact": "Positive" | "Neutral" | "Caution" | "Limited Data", "summary": "concise note" },
    { "factor": "Statistical Model", "impact": "Positive" | "Neutral" | "Caution" | "Limited Data", "summary": "concise note" }
  ],
  "riskWarning": "clear honest risk note reminding that outcomes are probabilistic and never 100% certain"
}

MATCH CONTEXT:
${contextBrief}`;

    const interaction = await ai.interactions.create({
      model: AI_MODEL,
      input: prompt,
      system_instruction:
        'You are PUNDIT, a senior multi-factor football prediction AI model. Evaluate form, league standings, head-to-head patterns, referees, live pitch weather, and statistical odds strictly from the supplied context. Return ONLY valid JSON with no markdown fences.',
      store: false,
    });
    const rawText = extractTextFromInteraction(interaction);
    aiResult = safeJsonParse(rawText);
    if (!aiResult) {
      console.warn('[runDeepAiMatchAnalysis] Non-JSON AI response:', rawText.slice(0, 200));
    }
  } catch (err) {
    console.warn('[runDeepAiMatchAnalysis] Gemini fallback used:', err instanceof Error ? err.message : err);
  }

  // Deterministic honest fallback factors if Gemini is momentarily rate-limited
  const defaultFactors: AiFactorAssessment[] = [
    {
      factor: 'Form & Momentum',
      impact: homeLast5.length || awayLast5.length ? 'Neutral' : 'Limited Data',
      summary: `${fixture.homeTeam} form: ${fixture.homeSnapshot?.formLast5 || 'N/A'} | ${fixture.awayTeam} form: ${fixture.awaySnapshot?.formLast5 || 'N/A'}.`,
    },
    {
      factor: 'League Standing',
      impact: fixture.homeSnapshot?.leaguePosition && fixture.awaySnapshot?.leaguePosition ? 'Positive' : 'Limited Data',
      summary: fixture.supportingStats.slice(0, 2).join(' · ') || 'League table positions unavailable.',
    },
    {
      factor: 'Head-to-Head Patterns',
      impact: h2hSummary ? 'Neutral' : 'Limited Data',
      summary: h2hSummary || 'No recent head-to-head series returned for this matchup.',
    },
    {
      factor: 'Referee Profile',
      impact: refereeName ? 'Neutral' : 'Limited Data',
      summary: refereeNote,
    },
    {
      factor: 'Weather & Pitch',
      impact: weather
        ? weather.precipitationProbPct !== null && weather.precipitationProbPct >= 60
          ? 'Caution'
          : 'Positive'
        : 'Limited Data',
      summary: weather
        ? `${weather.condition} (${weather.temperatureC ?? 'N/A'}°C, wind ${weather.windSpeedKmh ?? 'N/A'} km/h). ${weather.pitchImpactNote}`
        : 'Live venue weather unavailable.',
    },
    {
      factor: 'Statistical Model',
      impact: fixture.poisson ? 'Positive' : 'Limited Data',
      summary: fixture.reasons[0] || 'Dixon-Coles Poisson model evaluated available goals data.',
    },
  ];

  const validFactors: AiFactorAssessment[] = Array.isArray(aiResult?.factors) && aiResult.factors.length >= 4
    ? aiResult.factors.slice(0, 6)
    : defaultFactors;

  const adjustedProb = Number(aiResult?.aiAdjustedProbability);
  const safeProb =
    Number.isFinite(adjustedProb) && adjustedProb >= 5 && adjustedProb <= 95
      ? Math.round(adjustedProb)
      : Math.round(baseProb);

  const safeConf: ConfidenceLevel =
    aiResult?.aiConfidence === 'High' || aiResult?.aiConfidence === 'Moderate' || aiResult?.aiConfidence === 'Low'
      ? aiResult.aiConfidence
      : fixture.confidence === 'Insufficient Data'
      ? 'Low'
      : fixture.confidence;

  const safeRisk: DeepAiMatchAnalysis['riskRating'] =
    aiResult?.riskRating === 'Moderate' || aiResult?.riskRating === 'Elevated' || aiResult?.riskRating === 'High'
      ? aiResult.riskRating
      : safeProb >= 65
      ? 'Moderate'
      : safeProb >= 50
      ? 'Elevated'
      : 'High';

  // Deduplicate source citations
  const seenUrls = new Set<string>();
  const uniqueSources = sources.filter((s) => {
    const clean = sanitizeHttpUrl(s.url);
    if (!clean || seenUrls.has(clean)) return false;
    seenUrls.add(clean);
    return true;
  });

  return {
    fixtureId: fixture.id,
    match: `${fixture.homeTeam} vs ${fixture.awayTeam}`,
    competition: fixture.competition,
    modelName: aiResult ? `PUNDIT AI (${AI_MODEL})` : 'PUNDIT Multi-Factor Statistical Engine',
    analyzedAt: new Date().toISOString(),
    aiPrimaryPick: String(aiResult?.aiPrimaryPick || fixture.selectedMarket || 'Review Carefully'),
    aiAlternativeAngle: String(aiResult?.aiAlternativeAngle || 'Over 1.5 Goals / Double Chance hedge'),
    aiAdjustedProbability: safeProb,
    aiConfidence: safeConf,
    riskRating: safeRisk,
    tacticalSummary: String(
      aiResult?.tacticalSummary ||
        `${fixture.reasons[0] || ''} ${weather ? `Weather at ${venueName || 'venue'}: ${weather.condition}, ${weather.temperatureC ?? 'N/A'}°C.` : ''} ${h2hSummary ? `Historical series: ${h2hSummary}.` : ''}`.trim()
    ),
    refereeName,
    refereeNote,
    h2hSummary,
    h2hMatches,
    homeLast5,
    awayLast5,
    weather,
    factors: validFactors,
    riskWarning: String(
      aiResult?.riskWarning ||
        'Not 100% guaranteed. Football outcomes carry natural variance—you may win or lose on any selection. Never stake more than you can afford to lose (18+).'
    ),
    sources: uniqueSources,
  };
}
