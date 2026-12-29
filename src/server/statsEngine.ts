import type { ConfidenceLevel, MarketOption, PoissonSummary, TeamMatchSnapshot } from '../shared/types';

function factorial(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function poissonPmf(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
}

/**
 * Computes a Dixon-Coles-adjusted independent Poisson scoreline matrix (0..6 goals each)
 * from real retrieved attacking/defensive rates or xG metrics.
 */
export function computePoissonModel(
  home: TeamMatchSnapshot | undefined,
  away: TeamMatchSnapshot | undefined
): PoissonSummary | null {
  if (!home || !away) return null;

  // Prefer expected goals (xG) when verified, otherwise fall back to actual goals per game.
  const hAttack =
    typeof home.xGFor === 'number' && home.xGFor > 0
      ? home.xGFor
      : typeof home.goalsScoredPerGame === 'number' && home.goalsScoredPerGame >= 0
      ? home.goalsScoredPerGame
      : null;
  const hDefense =
    typeof home.xGAgainst === 'number' && home.xGAgainst > 0
      ? home.xGAgainst
      : typeof home.goalsConcededPerGame === 'number' && home.goalsConcededPerGame >= 0
      ? home.goalsConcededPerGame
      : null;
  const aAttack =
    typeof away.xGFor === 'number' && away.xGFor > 0
      ? away.xGFor
      : typeof away.goalsScoredPerGame === 'number' && away.goalsScoredPerGame >= 0
      ? away.goalsScoredPerGame
      : null;
  const aDefense =
    typeof away.xGAgainst === 'number' && away.xGAgainst > 0
      ? away.xGAgainst
      : typeof away.goalsConcededPerGame === 'number' && away.goalsConcededPerGame >= 0
      ? away.goalsConcededPerGame
      : null;

  if (hAttack === null || hDefense === null || aAttack === null || aDefense === null) {
    return null;
  }

  const leagueAvgGoals = 1.38;
  const homeAdvFactor = 1.12;
  const usedXg =
    typeof home.xGFor === 'number' &&
    home.xGFor > 0 &&
    typeof away.xGFor === 'number' &&
    away.xGFor > 0;

  let lambdaHome = ((hAttack / leagueAvgGoals) * (aDefense / leagueAvgGoals)) * leagueAvgGoals * homeAdvFactor;
  let lambdaAway = ((aAttack / leagueAvgGoals) * (hDefense / leagueAvgGoals)) * leagueAvgGoals * (1 / homeAdvFactor);

  // Guard extreme small-sample outliers
  lambdaHome = Math.min(4.0, Math.max(0.25, lambdaHome));
  lambdaAway = Math.min(3.6, Math.max(0.2, lambdaAway));

  const maxGoals = 6;
  const rho = -0.06; // subtle Dixon-Coles low-score correlation adjustment

  let homeWinProb = 0;
  let drawProb = 0;
  let awayWinProb = 0;
  let bttsYesProb = 0;
  let over15Prob = 0;
  let over25Prob = 0;
  let over35Prob = 0;
  const scoreProbs: Array<{ score: string; probability: number }> = [];

  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      let p = poissonPmf(h, lambdaHome) * poissonPmf(a, lambdaAway);
      // Dixon-Coles tau factor for low-scoring cells
      if (h === 0 && a === 0) p *= 1 - lambdaHome * lambdaAway * rho;
      else if (h === 0 && a === 1) p *= 1 + lambdaHome * rho;
      else if (h === 1 && a === 0) p *= 1 + lambdaAway * rho;
      else if (h === 1 && a === 1) p *= 1 - rho;

      p = Math.max(0, p);
      if (h > a) homeWinProb += p;
      else if (h === a) drawProb += p;
      else awayWinProb += p;

      if (h > 0 && a > 0) bttsYesProb += p;
      if (h + a >= 2) over15Prob += p;
      if (h + a >= 3) over25Prob += p;
      if (h + a >= 4) over35Prob += p;

      scoreProbs.push({ score: `${h}-${a}`, probability: p });
    }
  }

  // Normalize across truncated 0..6 grid
  const total = homeWinProb + drawProb + awayWinProb || 1;
  homeWinProb /= total;
  drawProb /= total;
  awayWinProb /= total;
  bttsYesProb = Math.min(0.99, bttsYesProb / total);
  over15Prob = Math.min(0.99, over15Prob / total);
  over25Prob = Math.min(0.99, over25Prob / total);
  over35Prob = Math.min(0.99, over35Prob / total);

  scoreProbs.sort((x, y) => y.probability - x.probability);
  const topScores = scoreProbs.slice(0, 4).map((s) => ({
    score: s.score,
    probability: Number(((s.probability / total) * 100).toFixed(1)),
  }));

  // Optional Elo blending check
  let eloHomeExpected: number | null = null;
  if (typeof home.eloEstimate === 'number' && typeof away.eloEstimate === 'number') {
    const eloDiff = home.eloEstimate + 65 - away.eloEstimate; // +65 home edge
    eloHomeExpected = Number((1 / (1 + Math.pow(10, -eloDiff / 400))).toFixed(3));
  }

  return {
    expectedHomeGoals: Number(lambdaHome.toFixed(2)),
    expectedAwayGoals: Number(lambdaAway.toFixed(2)),
    homeWinProb: Number(homeWinProb.toFixed(3)),
    drawProb: Number(drawProb.toFixed(3)),
    awayWinProb: Number(awayWinProb.toFixed(3)),
    bttsYesProb: Number(bttsYesProb.toFixed(3)),
    over15Prob: Number(over15Prob.toFixed(3)),
    over25Prob: Number(over25Prob.toFixed(3)),
    over35Prob: Number(over35Prob.toFixed(3)),
    under25Prob: Number((1 - over25Prob).toFixed(3)),
    topScores,
    eloHomeExpected,
    modelNote: usedXg
      ? 'Dixon-Coles adjusted Poisson model built from retrieved xG metrics.'
      : 'Dixon-Coles adjusted Poisson model built from retrieved goals scored/conceded per game.',
  };
}

export function deriveConfidence(probabilityPct: number | null, dataReliability: string): ConfidenceLevel {
  if (probabilityPct === null || dataReliability === 'Insufficient') return 'Insufficient Data';
  if (dataReliability === 'Limited') return probabilityPct >= 68 ? 'Moderate' : 'Low';
  if (probabilityPct >= 72) return 'High';
  if (probabilityPct >= 56) return 'Moderate';
  return 'Low';
}

export function buildMarketOptions(
  poisson: PoissonSummary | null,
  existingOdds: MarketOption[] = []
): MarketOption[] {
  if (!poisson) return existingOdds;

  const findOdds = (label: string) => {
    const lower = label.toLowerCase();
    return existingOdds.find(
      (m) =>
        m.selection.toLowerCase() === lower ||
        m.market.toLowerCase().includes(lower)
    );
  };

  const candidates: Array<{ market: string; selection: string; prob: number }> = [
    { market: 'Match Result (1X2)', selection: 'Home Win', prob: poisson.homeWinProb },
    { market: 'Match Result (1X2)', selection: 'Draw', prob: poisson.drawProb },
    { market: 'Match Result (1X2)', selection: 'Away Win', prob: poisson.awayWinProb },
    { market: 'Double Chance', selection: 'Home or Draw (1X)', prob: Math.min(0.98, poisson.homeWinProb + poisson.drawProb) },
    { market: 'Double Chance', selection: 'Away or Draw (X2)', prob: Math.min(0.98, poisson.awayWinProb + poisson.drawProb) },
    { market: 'Over/Under Goals', selection: 'Over 1.5 Goals', prob: poisson.over15Prob },
    { market: 'Over/Under Goals', selection: 'Over 2.5 Goals', prob: poisson.over25Prob },
    { market: 'Over/Under Goals', selection: 'Under 2.5 Goals', prob: poisson.under25Prob },
    { market: 'Over/Under Goals', selection: 'Over 3.5 Goals', prob: poisson.over35Prob },
    { market: 'Both Teams to Score', selection: 'BTTS Yes', prob: poisson.bttsYesProb },
    { market: 'Both Teams to Score', selection: 'BTTS No', prob: 1 - poisson.bttsYesProb },
    {
      market: 'Draw No Bet',
      selection: 'Home DNB',
      prob: poisson.homeWinProb / Math.max(0.01, poisson.homeWinProb + poisson.awayWinProb),
    },
    {
      market: 'Draw No Bet',
      selection: 'Away DNB',
      prob: poisson.awayWinProb / Math.max(0.01, poisson.homeWinProb + poisson.awayWinProb),
    },
  ];

  const merged: MarketOption[] = candidates.map((c) => {
    const match = findOdds(c.selection);
    const odds = match && typeof match.odds === 'number' && match.odds > 1 ? Number(match.odds.toFixed(2)) : null;
    const edge = odds ? Number((c.prob - 1 / odds).toFixed(3)) : null;
    return {
      market: c.market,
      selection: c.selection,
      odds,
      oddsSource: match?.oddsSource ?? null,
      estimatedProbability: Number(c.prob.toFixed(3)),
      modelEdge: edge,
    };
  });

  // Preserve any extra verified markets from external odds provider
  for (const existing of existingOdds) {
    if (!merged.some((m) => m.selection.toLowerCase() === existing.selection.toLowerCase())) {
      merged.push(existing);
    }
  }

  return merged;
}

export function combineAccumulator(
  selections: Array<{ odds: number; estimatedProbability: number }>
): { combinedOdds: number; combinedProbability: number; impliedProbability: number } {
  const combinedOdds = selections.reduce((acc, s) => acc * s.odds, 1);
  const combinedProb = selections.reduce((acc, s) => acc * (s.estimatedProbability / 100), 1) * 100;
  const impliedProb = combinedOdds > 0 ? (1 / combinedOdds) * 100 : 0;

  return {
    combinedOdds: Number(combinedOdds.toFixed(2)),
    combinedProbability: Number(combinedProb.toFixed(2)),
    impliedProbability: Number(impliedProb.toFixed(2)),
  };
}

export function safeShortCode(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0].slice(0, 2) + words[1].slice(0, 1)).toUpperCase();
  }
  return cleaned.slice(0, 3).toUpperCase() || 'CLB';
}

export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
