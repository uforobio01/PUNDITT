import React, { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { PoolFixture, WeeklyPoolsResponse } from '../shared/types';
import { ErrorState, LoadingSkeletonRows, SafeHeroImage, SectionHeader, SourcesStrip } from '../components/ui';

const POOLS_IMAGE = '/src/assets/images/pools_scoreboard_tunnel_1798556685220.jpg';

type PoolTab = 'All' | 'Strong Home' | 'Potential Draw' | 'Away Selection' | 'Alternative';

interface PoolsPageProps {
  data: WeeklyPoolsResponse | null;
  loading: boolean;
  error: string | null;
  onFetch: (refresh?: boolean) => void;
}

export const PoolsPage: React.FC<PoolsPageProps> = ({ data, loading, error, onFetch }) => {
  const [tab, setTab] = useState<PoolTab>('All');

  const filtered = useMemo<PoolFixture[]>(() => {
    const list = data?.fixtures ?? [];
    if (tab === 'All') return list;
    return list.filter((f) => f.category === tab);
  }, [data, tab]);

  const tabs: PoolTab[] = ['All', 'Strong Home', 'Potential Draw', 'Away Selection', 'Alternative'];

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Weekly Football Pools"
        subtitle="Live official UK & Scottish league pool coupon with Home/Draw/Away classifications, strong home selections, potential draws, and official full-time result comparisons."
        action={
          <button
            type="button"
            onClick={() => onFetch(true)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-4 py-2.5 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[42px] whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Loading Live Coupon…' : "Load This Week's Official Pool Coupon"}
          </button>
        }
      />

      {/* Provider Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0E1525]">
        <SafeHeroImage
          src={POOLS_IMAGE}
          alt="Stadium players tunnel overlooking a bright football pitch at night"
          className="absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="relative z-10 flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-medium text-[#10F07A]">
              {data ? `${data.provider} · ${data.season}` : 'Live Official Coupon Feed'}
            </div>
            <h3 className="mt-1 text-2xl font-bold text-white">
              {data ? data.weekLabel : "Load This Week's Official Pool Coupon"}
            </h3>
            {data?.coverageNote ? (
              <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-300">
                {data.coverageNote}
              </p>
            ) : (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => onFetch(true)}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-5 py-2.5 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[42px]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {loading ? 'Loading Live Data…' : "Load This Week's Official Pool Coupon"}
                </button>
              </div>
            )}
          </div>

          {data && (
            <div className="grid grid-cols-2 gap-4 sm:flex sm:items-center sm:gap-6 shrink-0">
              <div>
                <div className="text-[11px] text-slate-400">Fixtures</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-white">
                  {data.summary.total}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Strong Homes</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-white">
                  {data.summary.strongHomes}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Draws Picked</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-amber-300">
                  {data.summary.potentialDraws}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Accuracy</div>
                <div className="font-mono text-2xl font-bold tabular-nums text-[#10F07A]">
                  {data.summary.accuracyPct !== null ? `${data.summary.accuracyPct}%` : 'Live'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 min-h-[38px] ${
              tab === t
                ? 'bg-[#10F07A] text-[#04160C]'
                : 'bg-[#0E1525] border border-[#1E2A44] text-slate-300 hover:text-white'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeletonRows count={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => onFetch(true)} />
      ) : filtered.length > 0 ? (
        <div className="space-y-4">
          {/* Mobile vertical cards / Desktop structured table */}
          <div className="hidden md:block overflow-x-auto rounded-xl border border-[#1E2A44] bg-[#0E1525]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2A44] text-slate-400 bg-[#0B111E]">
                  <th className="py-3 px-4 font-medium">#</th>
                  <th className="py-3 pr-4 font-medium">Fixture &amp; Competition</th>
                  <th className="py-3 pr-4 font-medium">Pick</th>
                  <th className="py-3 pr-4 font-medium">Category</th>
                  <th className="py-3 pr-4 font-medium">Confidence</th>
                  <th className="py-3 pr-4 font-medium">Context</th>
                  <th className="py-3 pr-4 text-right font-medium">Official Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2A44]/60">
                {filtered.map((f) => (
                  <tr key={f.fixtureNumber} className="hover:bg-[#141D32]/50">
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400">
                      {String(f.fixtureNumber).padStart(2, '0')}
                    </td>
                    <td className="py-3.5 pr-4">
                      <div className="font-bold text-white">
                        {f.homeTeam} vs {f.awayTeam}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {f.competition} · {f.kickoff}
                      </div>
                    </td>
                    <td className="py-3.5 pr-4">
                      <div className="font-mono text-sm font-bold text-[#10F07A]">{f.prediction}</div>
                      <div className="text-[11px] text-slate-400">{f.predictionLabel}</div>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-300">{f.category}</td>
                    <td className="py-3.5 pr-4 text-slate-200 tabular-nums">
                      {f.confidence}
                      {f.estimatedProb !== null ? ` (${f.estimatedProb}%)` : ''}
                    </td>
                    <td className="py-3.5 pr-4 max-w-[260px] text-slate-400 leading-relaxed">
                      <div>{f.statsNote}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{f.h2hNote}</div>
                    </td>
                    <td className="py-3.5 pr-4 text-right font-mono tabular-nums">
                      {f.officialResult ? (
                        <span className={f.correct ? 'text-[#10F07A]' : 'text-rose-400'}>
                          {f.officialResult} ({f.correct ? 'Hit' : 'Miss'})
                        </span>
                      ) : (
                        <span className="text-slate-500">Pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {filtered.map((f) => (
              <div key={f.fixtureNumber} className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    <span className="font-mono text-[#10F07A]">#{String(f.fixtureNumber).padStart(2, '0')}</span> · {f.competition}
                  </span>
                  <span className="font-mono">{f.kickoff}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="text-base font-bold text-white">
                    {f.homeTeam} vs {f.awayTeam}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-lg font-bold text-[#10F07A]">{f.prediction}</div>
                    <div className="text-[10px] text-slate-400">{f.category}</div>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-300">{f.statsNote}</p>
                <div className="flex items-center justify-between border-t border-[#1E2A44] pt-2 text-[11px] text-slate-400">
                  <span>
                    Confidence: <span className="text-slate-200">{f.confidence}</span>
                  </span>
                  <span className="font-mono">
                    {f.officialResult ? (
                      <span className={f.correct ? 'text-[#10F07A]' : 'text-rose-400'}>
                        FT {f.officialResult} · {f.correct ? 'Hit' : 'Miss'}
                      </span>
                    ) : (
                      'Result pending'
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {data && <SourcesStrip sources={data.sources} lastUpdated={data.lastUpdated} />}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-8 text-center">
          <h3 className="text-base font-bold text-white">No pool fixtures in this view</h3>
          <p className="mt-2 text-sm text-slate-400">
            Click Refresh Coupon to retrieve the latest verified weekly pool fixture list.
          </p>
        </div>
      )}
    </div>
  );
};
