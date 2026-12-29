import React, { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TeamAnalysis } from '../shared/types';
import { getTeamAnalysis } from '../lib/api';
import { ErrorState, LoadingSkeletonRows, SectionHeader, SourcesStrip, TeamMonogram } from '../components/ui';

const POPULAR_CLUBS = ['Arsenal', 'Liverpool', 'Real Madrid', 'Barcelona', 'Bayern Munich', 'Inter Milan'];

interface TeamAnalysisPageProps {
  initialTeam?: string | null;
}

export const TeamAnalysisPage: React.FC<TeamAnalysisPageProps> = ({ initialTeam }) => {
  const [query, setQuery] = useState(initialTeam || '');
  const [team, setTeam] = useState<TeamAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runSearch = async (name: string, refresh = false) => {
    const clean = name.trim();
    if (clean.length < 2) return;
    setQuery(clean);
    setError(null);
    setLoading(true);
    try {
      const res = await getTeamAnalysis(clean, refresh);
      setTeam(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to retrieve club analysis.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialTeam) {
      runSearch(initialTeam);
    }
  }, [initialTeam]);

  const attackDefenseChart = team
    ? [
        { metric: 'Goals For / g', value: team.stats.goalsScoredPerGame ?? 0 },
        { metric: 'xG For / g', value: team.stats.xGForPerGame ?? 0 },
        { metric: 'Goals Agst / g', value: team.stats.goalsConcededPerGame ?? 0 },
        { metric: 'xG Agst / g', value: team.stats.xGAgainstPerGame ?? 0 },
      ].filter((d) => d.value > 0)
    : [];

  const marketPctChart = team
    ? [
        { market: 'Clean Sheet', pct: team.stats.cleanSheetPct ?? 0 },
        { market: 'BTTS', pct: team.stats.bttsPct ?? 0 },
        { market: 'Over 1.5', pct: team.stats.over15Pct ?? 0 },
        { market: 'Over 2.5', pct: team.stats.over25Pct ?? 0 },
        { market: 'Under 2.5', pct: team.stats.under25Pct ?? 0 },
      ].filter((d) => d.pct > 0)
    : [];

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Team Analysis"
        subtitle="Search any supported football club for standings, form, goals & expected goals splits, clean sheet trends, injuries, suspensions, and tactical outlook."
      />

      {/* Search Form */}
      <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search football club (e.g. Arsenal, Real Madrid, Enyimba)..."
              className="w-full rounded-lg border border-[#1E2A44] bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            className="rounded-lg bg-[#10F07A] px-6 py-2.5 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[44px] whitespace-nowrap"
          >
            {loading ? 'Analysing…' : 'Analyse Team'}
          </button>
        </form>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-xs text-slate-500 shrink-0">Quick lookup:</span>
          {POPULAR_CLUBS.map((club) => (
            <button
              key={club}
              type="button"
              onClick={() => runSearch(club)}
              className="rounded-md bg-[#141D32] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-[#10F07A] transition whitespace-nowrap shrink-0"
            >
              {club}
            </button>
          ))}
        </div>
      </div>

      {loading && <LoadingSkeletonRows count={4} />}
      {error && !loading && <ErrorState message={error} onRetry={() => runSearch(query, true)} />}

      {!loading && team && (
        <div className="space-y-6">
          {/* Club Profile Header */}
          <div className="flex flex-col gap-5 rounded-2xl border border-[#1E2A44] bg-[#0E1525] p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <TeamMonogram
                code={team.shortCode}
                logo={team.logo}
                alt={`${team.name} crest`}
                tone="home"
              />
              <div>
                <div className="text-xs text-slate-400">
                  {team.league}
                  {team.country ? ` · ${team.country}` : ''}
                  {team.stadium ? ` · ${team.stadium}` : ''}
                </div>
                <h3 className="text-2xl font-bold text-white">{team.name}</h3>
                <div className="mt-1 text-xs text-slate-400">
                  {team.manager ? `Manager: ${team.manager}` : 'Manager TBD'}
                  {team.expectedFormation ? ` · Formation ${team.expectedFormation}` : ''}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-xs text-slate-400">League Pos</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-[#10F07A]">
                  {team.leaguePosition ? `#${team.leaguePosition}` : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Points</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-white">
                  {team.points ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Recent Form</div>
                <div className="font-mono text-lg font-bold tracking-wider text-white">
                  {team.formString || '—'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => runSearch(team.name, true)}
                aria-label="Refresh team analysis"
                className="rounded-lg border border-[#1E2A44] bg-[#141D32] p-2.5 text-slate-300 hover:border-[#10F07A]/50 hover:text-white"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Home / Away / Last 10 KPI Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4">
              <div className="text-xs text-slate-400">Home Record</div>
              <div className="mt-1 font-mono text-lg font-bold text-white">{team.homeRecord}</div>
            </div>
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4">
              <div className="text-xs text-slate-400">Away Record</div>
              <div className="mt-1 font-mono text-lg font-bold text-white">{team.awayRecord}</div>
            </div>
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4">
              <div className="text-xs text-slate-400">Last 10 W-D-L</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                {team.last10Summary.won}-{team.last10Summary.drawn}-{team.last10Summary.lost}
              </div>
            </div>
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4">
              <div className="text-xs text-slate-400">Last 10 Goals</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-[#10F07A]">
                {team.last10Summary.goalsFor} : {team.last10Summary.goalsAgainst}
              </div>
            </div>
          </div>

          {/* Recharts Analytics Grid */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <h4 className="text-sm font-bold text-white">Attack vs Defence (Per Match)</h4>
              {attackDefenseChart.length > 0 ? (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={attackDefenseChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E2A44" vertical={false} />
                      <XAxis dataKey="metric" stroke="#94A3B8" tick={{ fontSize: 11 }} />
                      <YAxis stroke="#94A3B8" tick={{ fontSize: 11 }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0B111E',
                          borderColor: '#1E2A44',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="value" fill="#10F07A" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-400">
                  Per-game goals or xG metrics were not verified for this club.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <h4 className="text-sm font-bold text-white">Goal &amp; Market Frequencies (%)</h4>
              {marketPctChart.length > 0 ? (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={marketPctChart} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E2A44" vertical={false} />
                      <XAxis dataKey="market" stroke="#94A3B8" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} stroke="#94A3B8" tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(v: any) => [`${v}%`, 'Frequency']}
                        contentStyle={{
                          backgroundColor: '#0B111E',
                          borderColor: '#1E2A44',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="pct" fill="#00C864" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-xs text-slate-400">
                  Market frequency percentages were not publicly verified for this club.
                </p>
              )}
            </div>
          </div>

          {/* Last 5 Matches */}
          {team.last5.length > 0 && (
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <h4 className="text-sm font-bold text-white">Last Five Matches</h4>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2A44] text-slate-400">
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 pr-3 font-medium">Opponent</th>
                      <th className="py-2 pr-3 font-medium">Venue</th>
                      <th className="py-2 pr-3 font-medium">Competition</th>
                      <th className="py-2 text-right font-medium">Score / Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A44]/50">
                    {team.last5.map((m, i) => (
                      <tr key={i} className="text-slate-200">
                        <td className="py-2.5 pr-3 font-mono text-slate-400">{m.date}</td>
                        <td className="py-2.5 pr-3 font-semibold text-white">{m.opponent}</td>
                        <td className="py-2.5 pr-3 font-mono">{m.venue}</td>
                        <td className="py-2.5 pr-3 text-slate-400">{m.competition}</td>
                        <td
                          className={`py-2.5 text-right font-mono font-bold tabular-nums ${
                            m.result === 'W'
                              ? 'text-[#10F07A]'
                              : m.result === 'L'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }`}
                        >
                          {m.score} ({m.result})
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tactical / Injuries / News */}
          <div className="grid gap-5 lg:grid-cols-3">
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <h4 className="text-sm font-bold text-white">Tactical Overview</h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">{team.tacticalNote}</p>
            </div>

            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <h4 className="text-sm font-bold text-white">Injuries &amp; Suspensions</h4>
              {team.injuries.length === 0 && team.suspensions.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">
                  No major confirmed absences returned in public reports.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                  {team.injuries.map((inj, i) => (
                    <li key={`inj-${i}`}>
                      <span className="font-semibold text-white">{inj.player}</span> — {inj.detail} ({inj.status})
                    </li>
                  ))}
                  {team.suspensions.map((s, i) => (
                    <li key={`sus-${i}`}>
                      <span className="font-semibold text-amber-300">{s.player}</span> — Suspended: {s.detail}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <h4 className="text-sm font-bold text-white">Recent Club News</h4>
              {team.recentNews.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">No recent news links returned.</p>
              ) : (
                <ul className="mt-2 space-y-2.5 text-xs">
                  {team.recentNews.map((n, i) => (
                    <li key={i}>
                      {n.url ? (
                        <a
                          href={n.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1 font-medium text-slate-200 hover:text-[#10F07A]"
                        >
                          <span>{n.headline}</span>
                          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="font-medium text-slate-200">{n.headline}</span>
                      )}
                      <div className="text-[11px] text-slate-500">
                        {n.source} · {n.date}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <SourcesStrip sources={team.sources} lastUpdated={team.lastUpdated} />
        </div>
      )}

      {!loading && !team && !error && (
        <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-8 text-center">
          <h3 className="text-base font-bold text-white">Search any football club to begin</h3>
          <p className="mt-2 text-sm text-slate-400">
            Select a quick-lookup club above or enter a team name to retrieve live standings, xG charts, recent form, and injury intelligence.
          </p>
        </div>
      )}
    </div>
  );
};
