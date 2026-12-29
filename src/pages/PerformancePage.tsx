import React, { useEffect, useState } from 'react';
import type { PerformanceRecord, PerformanceResponse } from '../shared/types';
import { getPerformanceLedger } from '../lib/api';
import { getLocalPredictionSnapshots } from '../lib/storage';
import { ErrorState, LoadingSkeletonRows, SectionHeader } from '../components/ui';

export const PerformancePage: React.FC = () => {
  const [data, setData] = useState<PerformanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localRecords, setLocalRecords] = useState<PerformanceRecord[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPerformanceLedger();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load performance ledger.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setLocalRecords(getLocalPredictionSnapshots());
  }, []);

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Results & Performance"
        subtitle="Transparent public prediction accounting. Published records are read-only from a version-controlled file so historical win rates are never altered or exaggerated."
      />

      {loading ? (
        <LoadingSkeletonRows count={3} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : data ? (
        <div className="space-y-6">
          {/* KPI Summary */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <div className="text-xs text-slate-400">Published Records</div>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
                {data.summary.total}
              </div>
            </div>
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <div className="text-xs text-slate-400">Correct / Incorrect</div>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
                <span className="text-[#10F07A]">{data.summary.correct}</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-rose-400">{data.summary.incorrect}</span>
              </div>
            </div>
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <div className="text-xs text-slate-400">Pending Matches</div>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-amber-300">
                {data.summary.pending}
              </div>
            </div>
            <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
              <div className="text-xs text-slate-400">Verified Accuracy</div>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#10F07A]">
                {data.summary.accuracyPct !== null ? `${data.summary.accuracyPct}%` : 'N/A'}
              </div>
            </div>
          </div>

          {/* Transparency Notice */}
          <div className="rounded-xl border border-[#1E2A44] bg-[#0B111E] p-5 space-y-2">
            <div className="text-xs font-semibold text-[#10F07A]">
              Ledger Status · Last reviewed {data.lastReviewed}
            </div>
            <p className="text-sm leading-relaxed text-slate-200">{data.coverageStatus}</p>
            <p className="text-xs leading-relaxed text-slate-400">{data.transparencyNote}</p>
          </div>

          {/* Public Ledger Table */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-white">Public Immutable Record</h3>
            {data.records.length === 0 ? (
              <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-6 text-sm text-slate-400">
                No historical predictions have been committed to the verified public ledger yet. PUNDIT refuses to display simulated success rates or backfilled history.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#1E2A44] bg-[#0E1525]">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2A44] text-slate-400">
                      <th className="py-3 px-4 font-medium">Published</th>
                      <th className="py-3 pr-4 font-medium">Match</th>
                      <th className="py-3 pr-4 font-medium">Market</th>
                      <th className="py-3 pr-4 text-right font-medium">Odds</th>
                      <th className="py-3 pr-4 text-right font-medium">Result</th>
                      <th className="py-3 pr-4 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A44]/60">
                    {data.records.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 px-4 font-mono text-slate-400">{r.publishedAt}</td>
                        <td className="py-3 pr-4 font-semibold text-white">{r.match}</td>
                        <td className="py-3 pr-4 text-slate-300">{r.market}</td>
                        <td className="py-3 pr-4 text-right font-mono tabular-nums">
                          {r.odds ? r.odds.toFixed(2) : '—'}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono text-slate-300">
                          {r.result || '—'}
                        </td>
                        <td className="py-3 pr-4 text-right font-semibold">
                          <span
                            className={
                              r.status === 'correct'
                                ? 'text-[#10F07A]'
                                : r.status === 'incorrect'
                                ? 'text-rose-400'
                                : 'text-amber-300'
                            }
                          >
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Local Browser Tracked Picks */}
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-white">Your Local Tracked Picks (Browser Only)</h3>
            <p className="text-xs text-slate-400">
              Picks you click &quot;Track&quot; on are timestamped locally on this device for personal follow-up. No visitor data is uploaded to any database.
            </p>
            {localRecords.length === 0 ? (
              <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-6 text-sm text-slate-400">
                You have not tracked any predictions on this browser yet. Click &quot;Track&quot; on any fixture card in Today&apos;s Predictions to save a timestamped snapshot here.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#1E2A44] bg-[#0E1525]">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2A44] text-slate-400">
                      <th className="py-3 px-4 font-medium">Saved At</th>
                      <th className="py-3 pr-4 font-medium">Match</th>
                      <th className="py-3 pr-4 font-medium">Market</th>
                      <th className="py-3 pr-4 text-right font-medium">Odds</th>
                      <th className="py-3 pr-4 text-right font-medium">Est. Prob</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2A44]/60">
                    {localRecords.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 px-4 font-mono text-slate-400">
                          {new Date(r.publishedAt).toLocaleString()}
                        </td>
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-white">{r.match}</div>
                          <div className="text-[11px] text-slate-500">{r.competition}</div>
                        </td>
                        <td className="py-3 pr-4 text-[#10F07A] font-medium">{r.market}</td>
                        <td className="py-3 pr-4 text-right font-mono tabular-nums text-white">
                          {r.odds ? r.odds.toFixed(2) : '—'}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-300">
                          {r.estimatedProbability !== null ? `${r.estimatedProbability}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
};
