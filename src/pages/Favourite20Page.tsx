import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { AccumulatorTicket } from '../shared/types';
import { TicketView } from '../components/TicketView';
import { ErrorState, LoadingSkeletonRows, SectionHeader } from '../components/ui';

interface Favourite20PageProps {
  ticket: AccumulatorTicket | null;
  loading: boolean;
  error: string | null;
  onGenerate: (opts?: { alt?: boolean; refresh?: boolean; excludeIds?: string[] }) => void;
}

export const Favourite20Page: React.FC<Favourite20PageProps> = ({
  ticket,
  loading,
  error,
  onGenerate,
}) => {
  const [mode, setMode] = useState<'favourite-20' | 'alt-20'>('favourite-20');

  const handlePrimary = () => {
    setMode('favourite-20');
    onGenerate({ alt: false });
  };

  const handleAlt = () => {
    setMode('alt-20');
    const exclude = ticket?.selections.map((s) => s.fixtureId) ?? [];
    onGenerate({ alt: true, excludeIds: exclude });
  };

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="PUNDIT Favourite 20"
        subtitle="Maximum of five matches per ticket, mathematically combined from publicly available decimal odds targeting approximately 20.00 odds. Never forced, never fabricated."
      />

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handlePrimary}
          disabled={loading}
          className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-bold transition min-h-[44px] disabled:opacity-60 ${
            mode === 'favourite-20'
              ? 'bg-[#10F07A] text-[#04160C] hover:bg-[#00C864]'
              : 'border border-[#1E2A44] bg-[#0E1525] text-white hover:border-[#10F07A]/50'
          }`}
        >
          Generate Favourite 20
        </button>
        <button
          type="button"
          onClick={handleAlt}
          disabled={loading}
          className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition min-h-[44px] disabled:opacity-60 ${
            mode === 'alt-20'
              ? 'bg-[#10F07A] text-[#04160C] hover:bg-[#00C864]'
              : 'border border-[#1E2A44] bg-[#0E1525] text-white hover:border-[#10F07A]/50'
          }`}
        >
          Generate Alternative 20
        </button>
        <button
          type="button"
          onClick={() => onGenerate({ alt: mode === 'alt-20', refresh: true })}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-[#10F07A]/50 transition min-h-[44px] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Analysis
        </button>
      </div>

      {/* Rules Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 border-y border-[#1E2A44] py-4 text-xs">
        <div>
          <div className="text-slate-400">Max Matches</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-white">5 Selections</div>
        </div>
        <div>
          <div className="text-slate-400">Target Multiplier</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-[#10F07A]">≈ 20.00 Odds</div>
        </div>
        <div>
          <div className="text-slate-400">Pricing Integrity</div>
          <div className="mt-0.5 text-sm font-semibold text-white">No Fabricated Odds</div>
        </div>
        <div>
          <div className="text-slate-400">Probability Model</div>
          <div className="mt-0.5 text-sm font-semibold text-white">Poisson + Edge Rank</div>
        </div>
      </div>

      {loading ? (
        <LoadingSkeletonRows count={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => onGenerate({ alt: mode === 'alt-20', refresh: true })} />
      ) : ticket ? (
        <TicketView
          ticket={ticket}
          busy={loading}
          onRefresh={() => onGenerate({ alt: mode === 'alt-20', refresh: true })}
          onAlternative={handleAlt}
        />
      ) : (
        <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-8 text-center">
          <h3 className="text-lg font-bold text-white">Build Today&apos;s Favourite 20 Ticket</h3>
          <p className="mt-2 max-w-md mx-auto text-sm text-slate-400">
            Click Generate Favourite 20 to evaluate today&apos;s upcoming fixtures, rank selections by model probability and odds value, and compute exact combined decimal odds.
          </p>
          <button
            type="button"
            onClick={handlePrimary}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-6 py-3 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[44px]"
          >
            Generate Favourite 20
          </button>
        </div>
      )}
    </div>
  );
};
