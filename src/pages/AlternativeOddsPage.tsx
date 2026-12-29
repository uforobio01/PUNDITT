import React, { useState } from 'react';
import type { AccumulatorTicket, TicketTier } from '../shared/types';
import { generateTicket } from '../lib/api';
import { TicketView } from '../components/TicketView';
import { ErrorState, LoadingSkeletonRows, SectionHeader } from '../components/ui';

const TIERS: Array<{ id: TicketTier; label: string; target: string; risk: string }> = [
  { id: 'alt-20', label: 'Alternative 20', target: '≈ 20.00', risk: 'High Risk' },
  { id: 'odds-10', label: '10 Odds', target: '≈ 10.00', risk: 'Moderate-High' },
  { id: 'odds-30', label: '30 Odds', target: '≈ 30.00', risk: 'Very High Risk' },
  { id: 'odds-50', label: '50 Odds', target: '≈ 50.00', risk: 'Extreme Risk' },
  { id: 'high-risk', label: 'High-Risk', target: '≈ 75.00+', risk: 'Extreme Risk' },
];

interface AlternativeOddsPageProps {
  selectedDate: string;
}

export const AlternativeOddsPage: React.FC<AlternativeOddsPageProps> = ({ selectedDate }) => {
  const [activeTier, setActiveTier] = useState<TicketTier>('odds-10');
  const [ticketsByTier, setTicketsByTier] = useState<Partial<Record<TicketTier, AccumulatorTicket>>>({});
  const [loadingTier, setLoadingTier] = useState<TicketTier | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTier = async (tier: TicketTier, refresh = false) => {
    setActiveTier(tier);
    setError(null);
    setLoadingTier(tier);
    try {
      const existing = ticketsByTier[tier];
      const exclude = refresh && existing ? existing.selections.map((s) => s.fixtureId) : [];
      const ticket = await generateTicket({
        tier,
        date: selectedDate,
        refresh,
        excludeFixtureIds: exclude,
      });
      setTicketsByTier((prev) => ({ ...prev, [tier]: ticket }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate accumulator combination.');
    } finally {
      setLoadingTier(null);
    }
  };

  const generatedList = Object.values(ticketsByTier).filter(Boolean) as AccumulatorTicket[];
  const currentTicket = ticketsByTier[activeTier];

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Alternative Odds Generator"
        subtitle="Compare multi-market accumulator tiers from 10 to high-risk combinations. Every combination is capped at five matches and carries explicit risk labelling."
      />

      {/* Tier Selector Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {TIERS.map((t) => {
          const active = activeTier === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => (ticketsByTier[t.id] ? setActiveTier(t.id) : loadTier(t.id))}
              className={`rounded-lg px-4 py-2.5 text-left transition shrink-0 min-h-[48px] border ${
                active
                  ? 'border-[#10F07A] bg-[#10F07A]/10 text-white'
                  : 'border-[#1E2A44] bg-[#0E1525] text-slate-300 hover:border-[#2C3D63]'
              }`}
            >
              <div className="text-xs font-bold whitespace-nowrap">{t.label}</div>
              <div className="font-mono text-[11px] tabular-nums text-slate-400">
                {t.target} · {t.risk}
              </div>
            </button>
          );
        })}
      </div>

      {/* Risk Honesty Notice */}
      <p className="text-xs leading-relaxed text-amber-300/90">
        High-odds accumulators compound variance exponentially. No combination generated here is safe or guaranteed—always compare implied odds against independent joint probability estimates.
      </p>

      {/* Active Ticket */}
      {loadingTier === activeTier ? (
        <LoadingSkeletonRows count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => loadTier(activeTier, true)} />
      ) : currentTicket ? (
        <TicketView
          ticket={currentTicket}
          busy={loadingTier !== null}
          onRefresh={() => loadTier(activeTier, true)}
          onAlternative={() => loadTier(activeTier, true)}
        />
      ) : (
        <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-8 text-center">
          <h3 className="text-lg font-bold text-white">
            Generate {TIERS.find((t) => t.id === activeTier)?.label} Combination
          </h3>
          <p className="mt-2 text-sm text-slate-400 max-w-md mx-auto">
            Select up to five distinct fixtures from today&apos;s verified slate matched closest to this target odds band.
          </p>
          <button
            type="button"
            onClick={() => loadTier(activeTier)}
            className="mt-5 rounded-lg bg-[#10F07A] px-6 py-3 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[44px]"
          >
            Generate Combination
          </button>
        </div>
      )}

      {/* Side-by-side comparison matrix when multiple tickets generated */}
      {generatedList.length >= 2 && (
        <section className="space-y-3 rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
          <h3 className="text-lg font-bold text-white">Ticket Comparison</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#1E2A44] text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Ticket Tier</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Legs</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Combined Odds</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Est. Probability</th>
                  <th className="py-2.5 text-right font-medium">Risk Class</th>
                </tr>
              </thead>
              <tbody>
                {generatedList.map((tk) => (
                  <tr key={tk.id} className="border-b border-[#1E2A44]/50 text-slate-200">
                    <td className="py-2.5 pr-3 font-semibold text-white">{tk.title}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {tk.insufficient ? '0' : tk.selections.length}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#10F07A]">
                      {tk.insufficient ? 'N/A' : tk.combinedOdds.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                      {tk.insufficient ? '—' : `${tk.combinedProbability.toFixed(2)}%`}
                    </td>
                    <td className="py-2.5 text-right text-amber-300">{tk.riskClassification}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
