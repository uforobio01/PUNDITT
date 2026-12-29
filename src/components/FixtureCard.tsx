import React, { useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  Scale,
  Sparkles,
  Wind,
} from 'lucide-react';
import type { DeepAiMatchAnalysis, FixturePrediction } from '../shared/types';
import { copyTextToClipboard, requestDeepAiAnalysis } from '../lib/api';
import { saveLocalPredictionSnapshot } from '../lib/storage';
import { TeamMonogram } from './ui';

interface FixtureCardProps {
  fixture: FixturePrediction;
  defaultExpanded?: boolean;
  onInspectTeam?: (teamName: string) => void;
}

export const FixtureCard: React.FC<FixtureCardProps> = ({
  fixture,
  defaultExpanded = false,
  onInspectTeam,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<DeepAiMatchAnalysis | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const handleRunDeepAi = async () => {
    setExpanded(true);
    if (aiAnalysis || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestDeepAiAnalysis(fixture);
      setAiAnalysis(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to complete deep AI analysis.');
    } finally {
      setAiLoading(false);
    }
  };

  const statusLabel: Record<FixturePrediction['status'], string> = {
    upcoming: 'Upcoming',
    live: 'Live',
    postponed: 'Postponed',
    completed: 'Full Time',
    unknown: 'Status TBD',
  };

  const statusColor =
    fixture.status === 'live'
      ? 'text-[#10F07A]'
      : fixture.status === 'completed'
      ? 'text-slate-300'
      : fixture.status === 'postponed'
      ? 'text-amber-400'
      : 'text-slate-400';

  const confidenceColor =
    fixture.confidence === 'High'
      ? 'text-[#10F07A]'
      : fixture.confidence === 'Moderate'
      ? 'text-amber-300'
      : fixture.confidence === 'Low'
      ? 'text-orange-300'
      : 'text-slate-400';

  const handleCopy = async () => {
    const text = [
      `${fixture.homeTeam} vs ${fixture.awayTeam} (${fixture.competition})`,
      `Kickoff: ${fixture.date} · ${fixture.kickoffTime}`,
      `Pick: ${fixture.selectedMarket}${fixture.selectedOdds ? ` @ ${fixture.selectedOdds.toFixed(2)}` : ''}`,
      fixture.estimatedProbability !== null ? `Est. Probability: ${fixture.estimatedProbability}%` : '',
      `Confidence: ${fixture.confidence}`,
      fixture.reasons[0] ? `Note: ${fixture.reasons[0]}` : '',
      'Analysed with PUNDIT — informational estimates, not guarantees.',
    ]
      .filter(Boolean)
      .join('\n');
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSaveLocal = () => {
    saveLocalPredictionSnapshot({
      publishedAt: fixture.lastUpdated,
      match: `${fixture.homeTeam} vs ${fixture.awayTeam}`,
      competition: fixture.competition,
      market: fixture.selectedMarket,
      odds: fixture.selectedOdds,
      estimatedProbability: fixture.estimatedProbability,
      status: 'pending',
      result: fixture.score || null,
      ticketType: 'Single Prediction',
    });
    setSaved(true);
  };

  return (
    <article className="rounded-xl border border-[#1E2A44] bg-[#0E1525] transition-colors hover:border-[#2C3D63]">
      <div className="p-4 sm:p-5">
        {/* Clean unboxed metadata header */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <span className="font-medium text-slate-300 truncate max-w-[200px]">
              {fixture.competition}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{fixture.kickoffTime}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${statusColor}`}>
              {statusLabel[fixture.status]}
              {fixture.score ? ` (${fixture.score})` : ''}
            </span>
          </div>
          <span className="text-slate-400 tabular-nums">
            Data: <span className="text-slate-200">{fixture.dataReliability}</span>
          </span>
        </div>

        {/* Teams + Core Prediction */}
        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <TeamMonogram
                code={fixture.homeCode}
                logo={fixture.homeLogo}
                alt={`${fixture.homeTeam} crest`}
                tone="home"
              />
              <div className="min-w-0">
                {onInspectTeam ? (
                  <button
                    type="button"
                    onClick={() => onInspectTeam(fixture.homeTeam)}
                    className="text-left text-base font-bold text-white hover:text-[#10F07A] transition truncate max-w-[210px] block"
                  >
                    {fixture.homeTeam}
                  </button>
                ) : (
                  <span className="text-base font-bold text-white truncate max-w-[210px] block">
                    {fixture.homeTeam}
                  </span>
                )}
                {fixture.homeSnapshot?.formLast5 && (
                  <span className="font-mono text-[11px] tracking-wider text-slate-400">
                    Form {fixture.homeSnapshot.formLast5}
                    {fixture.homeSnapshot.leaguePosition ? ` · #${fixture.homeSnapshot.leaguePosition}` : ''}
                  </span>
                )}
              </div>
            </div>

            <span className="text-xs font-semibold text-slate-500 sm:px-1">vs</span>

            <div className="flex items-center gap-2.5 min-w-0">
              <TeamMonogram
                code={fixture.awayCode}
                logo={fixture.awayLogo}
                alt={`${fixture.awayTeam} crest`}
                tone="away"
              />
              <div className="min-w-0">
                {onInspectTeam ? (
                  <button
                    type="button"
                    onClick={() => onInspectTeam(fixture.awayTeam)}
                    className="text-left text-base font-bold text-white hover:text-[#10F07A] transition truncate max-w-[210px] block"
                  >
                    {fixture.awayTeam}
                  </button>
                ) : (
                  <span className="text-base font-bold text-white truncate max-w-[210px] block">
                    {fixture.awayTeam}
                  </span>
                )}
                {fixture.awaySnapshot?.formLast5 && (
                  <span className="font-mono text-[11px] tracking-wider text-slate-400">
                    Form {fixture.awaySnapshot.formLast5}
                    {fixture.awaySnapshot.leaguePosition ? ` · #${fixture.awaySnapshot.leaguePosition}` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Prediction Readout */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#1E2A44] pt-3 lg:border-t-0 lg:pt-0 lg:justify-end lg:text-right">
            <div>
              <div className="text-xs text-slate-400">Suggested Market</div>
              <div className="mt-0.5 text-sm font-bold text-white">{fixture.selectedMarket}</div>
              <div className="mt-0.5 text-xs text-slate-400">
                Confidence: <span className={`font-semibold ${confidenceColor}`}>{fixture.confidence}</span>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div>
                <div className="text-xs text-slate-400">Est. Prob</div>
                <div className="font-mono text-lg font-bold tabular-nums text-[#10F07A]">
                  {fixture.estimatedProbability !== null ? `${fixture.estimatedProbability}%` : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">
                  {fixture.userEnteredOdds ? 'Your Odds' : fixture.oddsVerified ? 'Odds' : 'Odds'}
                </div>
                <div className="font-mono text-lg font-bold tabular-nums text-white">
                  {fixture.selectedOdds !== null ? fixture.selectedOdds.toFixed(2) : 'N/A'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Ambiguity warning when resolving user-submitted games */}
        {fixture.ambiguous && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <strong>Needs verification:</strong>{' '}
            {fixture.ambiguityNote || 'Team name or fixture pairing was ambiguous in public records.'}
          </div>
        )}

        {/* Primary reasoning line + controls */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#1E2A44] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-300 max-w-2xl">
            {fixture.reasons[0] ||
              fixture.supportingStats[0] ||
              'Insufficient verified match data returned to publish a strong statistical rationale.'}
          </p>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunDeepAi}
              disabled={aiLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#10F07A]/15 border border-[#10F07A]/40 px-3 py-1.5 text-xs font-bold text-[#10F07A] transition hover:bg-[#10F07A]/25 disabled:opacity-60 min-h-[36px] whitespace-nowrap"
              title="Run Gemini AI scan with form, standings, H2H, referee, and live weather"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {aiLoading ? 'Scanning…' : aiAnalysis ? 'AI Scan Ready' : 'AI Deep Scan'}
            </button>
            <button
              type="button"
              onClick={handleSaveLocal}
              disabled={saved}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#141D32] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#10F07A]/50 disabled:text-[#10F07A] min-h-[36px] whitespace-nowrap"
              title="Bookmark locally to browser snapshot"
            >
              {saved ? (
                <BookmarkCheck className="h-3.5 w-3.5 text-[#10F07A]" aria-hidden="true" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {saved ? 'Saved' : 'Track'}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#141D32] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#10F07A]/50 min-h-[36px] whitespace-nowrap"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#10F07A]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#141D32] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-[#1E2A44] min-h-[36px] whitespace-nowrap"
            >
              {expanded ? 'Hide Detail' : 'Details'}
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Deep Analysis */}
      {expanded && (
        <div className="border-t border-[#1E2A44] bg-[#0B111E] p-4 sm:p-5 space-y-5">
          {/* MULTI-FACTOR AI MATCH INTELLIGENCE PANEL */}
          <div className="rounded-xl border border-[#10F07A]/35 bg-[#0C1724] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#10F07A]">
                <Sparkles className="h-4 w-4" />
                Multi-Factor AI Intelligence (Form · Standings · H2H · Referee · Weather)
              </div>
              {!aiAnalysis && !aiLoading && (
                <button
                  type="button"
                  onClick={handleRunDeepAi}
                  className="rounded-lg bg-[#10F07A] px-3 py-1.5 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[32px]"
                >
                  Run AI Scan
                </button>
              )}
            </div>

            {aiLoading && (
              <div className="flex items-center gap-2 text-xs text-slate-300 py-2">
                <Loader2 className="h-4 w-4 animate-spin text-[#10F07A]" />
                Retrieving ESPN match summary (referee, H2H, last 5), live Open-Meteo venue weather, and running Gemini AI model…
              </div>
            )}

            {aiError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {aiError}
              </div>
            )}

            {aiAnalysis && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4 rounded-lg border border-[#1E2A44] bg-[#070B14] p-3 text-xs">
                  <div>
                    <div className="text-slate-400">AI Primary Pick</div>
                    <div className="mt-0.5 font-bold text-white">{aiAnalysis.aiPrimaryPick}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Alternative Angle</div>
                    <div className="mt-0.5 font-semibold text-slate-200">{aiAnalysis.aiAlternativeAngle}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Adjusted Prob</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#10F07A] tabular-nums">
                      {aiAnalysis.aiAdjustedProbability}% ({aiAnalysis.aiConfidence})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Risk Rating</div>
                    <div
                      className={`mt-0.5 font-bold ${
                        aiAnalysis.riskRating === 'Moderate'
                          ? 'text-[#10F07A]'
                          : aiAnalysis.riskRating === 'Elevated'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {aiAnalysis.riskRating}
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-200">
                  {aiAnalysis.tacticalSummary}
                </p>

                {/* Live Weather & Referee Bar */}
                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                      <CloudRain className="h-3.5 w-3.5 text-sky-400" />
                      Live Venue Weather
                    </div>
                    {aiAnalysis.weather ? (
                      <>
                        <div className="font-mono text-white">
                          {aiAnalysis.weather.condition} ·{' '}
                          {aiAnalysis.weather.temperatureC !== null ? `${aiAnalysis.weather.temperatureC}°C` : '—'} ·{' '}
                          <span className="inline-flex items-center gap-1">
                            <Wind className="h-3 w-3 text-slate-400" />
                            {aiAnalysis.weather.windSpeedKmh !== null ? `${Math.round(aiAnalysis.weather.windSpeedKmh)} km/h` : '—'}
                          </span>
                          {aiAnalysis.weather.precipitationProbPct !== null
                            ? ` · Rain ${aiAnalysis.weather.precipitationProbPct}%`
                            : ''}
                        </div>
                        <p className="text-[11px] text-slate-400">{aiAnalysis.weather.pitchImpactNote}</p>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-400">Weather forecast unavailable for this venue.</p>
                    )}
                  </div>

                  <div className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3 space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                      <Scale className="h-3.5 w-3.5 text-amber-300" />
                      Assigned Referee
                    </div>
                    <div className="font-semibold text-white">
                      {aiAnalysis.refereeName || 'Not yet published'}
                    </div>
                    <p className="text-[11px] text-slate-400">{aiAnalysis.refereeNote}</p>
                  </div>
                </div>

                {/* 6-Factor Breakdown Grid */}
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {aiAnalysis.factors.map((fac, idx) => (
                    <div key={idx} className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{fac.factor}</span>
                        <span
                          className={`font-mono text-[10px] font-bold ${
                            fac.impact === 'Positive'
                              ? 'text-[#10F07A]'
                              : fac.impact === 'Caution'
                              ? 'text-amber-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {fac.impact}
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-400">{fac.summary}</p>
                    </div>
                  ))}
                </div>

                {/* H2H Recent Meetings */}
                {aiAnalysis.h2hMatches.length > 0 && (
                  <div className="text-xs text-slate-400">
                    <span className="font-semibold text-slate-200">Recent H2H:</span>{' '}
                    {aiAnalysis.h2hSummary ? `${aiAnalysis.h2hSummary} — ` : ''}
                    {aiAnalysis.h2hMatches.map((m) => `${m.summary} (${m.score})`).join(' · ')}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2A44] pt-2.5 text-[11px] text-amber-200/85">
                  <span>{aiAnalysis.riskWarning}</span>
                  <span className="font-mono text-slate-400">{aiAnalysis.modelName}</span>
                </div>
              </div>
            )}
          </div>
          {/* Statistical Poisson Model Summary */}
          {fixture.poisson && (
            <div>
              <h4 className="text-xs font-semibold text-slate-300">
                Poisson &amp; Expected Goals Model
              </h4>
              <p className="mt-1 text-xs text-slate-400">{fixture.poisson.modelNote}</p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="border-t border-[#1E2A44] pt-2">
                  <div className="text-xs text-slate-400">Expected Goals</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    {fixture.poisson.expectedHomeGoals.toFixed(2)} – {fixture.poisson.expectedAwayGoals.toFixed(2)}
                  </div>
                </div>
                <div className="border-t border-[#1E2A44] pt-2">
                  <div className="text-xs text-slate-400">1X2 Probabilities</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    {Math.round(fixture.poisson.homeWinProb * 100)}% / {Math.round(fixture.poisson.drawProb * 100)}% / {Math.round(fixture.poisson.awayWinProb * 100)}%
                  </div>
                </div>
                <div className="border-t border-[#1E2A44] pt-2">
                  <div className="text-xs text-slate-400">Over 1.5 / 2.5</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#10F07A]">
                    {Math.round(fixture.poisson.over15Prob * 100)}% / {Math.round(fixture.poisson.over25Prob * 100)}%
                  </div>
                </div>
                <div className="border-t border-[#1E2A44] pt-2">
                  <div className="text-xs text-slate-400">BTTS Yes</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-white">
                    {Math.round(fixture.poisson.bttsYesProb * 100)}%
                  </div>
                </div>
              </div>
              {fixture.poisson.topScores.length > 0 && (
                <div className="mt-3 text-xs text-slate-400">
                  Most likely modeled scorelines:{' '}
                  <span className="font-mono tabular-nums text-slate-200">
                    {fixture.poisson.topScores.map((s) => `${s.score} (${s.probability}%)`).join(' · ')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Supporting stats / reasons / risks */}
          <div className="grid gap-5 md:grid-cols-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-300">Supporting Statistics</h4>
              {fixture.supportingStats.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {fixture.supportingStats.map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">Limited verified stats retrieved.</p>
              )}
              {fixture.headToHeadSummary && (
                <p className="mt-2.5 text-xs text-slate-400">
                  <span className="text-slate-300 font-medium">Head-to-head:</span>{' '}
                  {fixture.headToHeadSummary}
                </p>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-300">Reasons for Selection</h4>
              {fixture.reasons.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {fixture.reasons.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">No strong rationale available.</p>
              )}
            </div>

            <div>
              <h4 className="text-xs font-semibold text-amber-300">Key Risk Factors</h4>
              {fixture.riskFactors.length > 0 ? (
                <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-slate-300">
                  {fixture.riskFactors.map((rf, i) => (
                    <li key={i}>• {rf}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  All match predictions remain probabilistic estimates subject to match variance.
                </p>
              )}
              {(fixture.homeSnapshot?.injuries?.length || fixture.awaySnapshot?.injuries?.length) ? (
                <p className="mt-2.5 text-xs text-slate-400">
                  <span className="text-slate-300 font-medium">Absences noted:</span>{' '}
                  {[
                    ...(fixture.homeSnapshot?.injuries || []).slice(0, 3),
                    ...(fixture.awaySnapshot?.injuries || []).slice(0, 3),
                  ].join(', ')}
                </p>
              ) : null}
            </div>
          </div>

          {/* Available Markets Table */}
          {fixture.availableMarkets.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-300">Market Probability Breakdown</h4>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2A44] text-slate-400">
                      <th className="py-2 pr-3 font-medium">Selection</th>
                      <th className="py-2 pr-3 font-medium">Market</th>
                      <th className="py-2 pr-3 text-right font-medium">Est. Prob</th>
                      <th className="py-2 pr-3 text-right font-medium">Odds</th>
                      <th className="py-2 text-right font-medium">Model Edge</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fixture.availableMarkets.slice(0, 8).map((m, idx) => (
                      <tr key={idx} className="border-b border-[#1E2A44]/50 text-slate-200">
                        <td className="py-2 pr-3 font-medium text-white">{m.selection}</td>
                        <td className="py-2 pr-3 text-slate-400">{m.market}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">
                          {Math.round(m.estimatedProbability * 100)}%
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">
                          {m.odds ? m.odds.toFixed(2) : '—'}
                        </td>
                        <td
                          className={`py-2 text-right font-mono tabular-nums ${
                            m.modelEdge !== null && m.modelEdge > 0.02
                              ? 'text-[#10F07A]'
                              : m.modelEdge !== null && m.modelEdge < -0.04
                              ? 'text-rose-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {m.modelEdge !== null
                            ? `${m.modelEdge > 0 ? '+' : ''}${(m.modelEdge * 100).toFixed(1)}%`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Attribution */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#1E2A44] pt-3 text-xs text-slate-400">
            <span>
              Source: <span className="text-slate-300">{fixture.dataSource}</span>
            </span>
            {fixture.oddsProvider && (
              <>
                <span aria-hidden="true">·</span>
                <span>Odds: {fixture.oddsProvider}</span>
              </>
            )}
            {fixture.citations.slice(0, 2).map((c, i) => (
              <a
                key={i}
                href={c.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#10F07A] hover:underline"
              >
                {c.title}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      )}
    </article>
  );
};
