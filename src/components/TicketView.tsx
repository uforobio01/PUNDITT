import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, ExternalLink, RefreshCw, Share2 } from 'lucide-react';
import type { AccumulatorTicket } from '../shared/types';
import { copyTextToClipboard, shareText } from '../lib/api';
import { SourcesStrip } from './ui';

interface TicketViewProps {
  ticket: AccumulatorTicket;
  onRefresh?: () => void;
  onAlternative?: () => void;
  busy?: boolean;
}

export const TicketView: React.FC<TicketViewProps> = ({
  ticket,
  onRefresh,
  onAlternative,
  busy = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const formatTicketText = () => {
    const lines = [
      `${ticket.title} (${ticket.combinedOdds.toFixed(2)} combined decimal odds)`,
      `Est. joint probability (assuming independence): ${ticket.combinedProbability.toFixed(2)}%`,
      `Risk classification: ${ticket.riskClassification}`,
      '',
      ...ticket.selections.map(
        (s, i) =>
          `${i + 1}. ${s.match} (${s.competition}) — ${s.market} @ ${s.odds.toFixed(2)} (${s.estimatedProbability}% est.)`
      ),
      '',
      'Note: Probabilities are model estimates assuming independence, not guaranteed outcomes.',
    ];
    return lines.join('\n');
  };

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(formatTicketText());
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleShare = async () => {
    const result = await shareText(ticket.title, formatTicketText());
    if (result === 'copied') {
      setShareFeedback('Ticket copied for sharing');
      setTimeout(() => setShareFeedback(null), 2200);
    } else if (result === 'shared') {
      setShareFeedback('Shared');
      setTimeout(() => setShareFeedback(null), 2200);
    }
  };

  if (ticket.insufficient) {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-[#0E1525] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
          <div>
            <h3 className="text-lg font-bold text-white">{ticket.title} — Insufficient Verified Odds</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {ticket.insufficientReason}
            </p>
            {ticket.honestyNotice && (
              <p className="mt-2 text-xs text-slate-400">{ticket.honestyNotice}</p>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={busy}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-4 py-2 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[40px]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh Analysis
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] overflow-hidden">
      {/* Summary Header */}
      <div className="flex flex-col gap-5 border-b border-[#1E2A44] p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="text-xs font-medium text-slate-400">
            {ticket.selections.length} Match{ticket.selections.length === 1 ? '' : 'es'} · Target {ticket.targetOdds.toFixed(2)} Odds · Risk: <span className="text-amber-300">{ticket.riskClassification}</span>
          </div>
          <h3 className="mt-1 text-2xl font-bold text-white">{ticket.title}</h3>
          {ticket.honestyNotice && (
            <p className="mt-2 text-xs leading-relaxed text-amber-300 max-w-xl">
              {ticket.honestyNotice}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-6">
          <div>
            <div className="text-xs text-slate-400">Combined Decimal Odds</div>
            <div className="font-mono text-4xl font-bold tabular-nums text-[#10F07A] leading-none mt-1">
              {ticket.combinedOdds.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Est. Joint Probability</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-white leading-none mt-1">
              {ticket.combinedProbability.toFixed(2)}%
            </div>
            <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
              Implied: {ticket.impliedProbability.toFixed(2)}%
            </div>
          </div>
        </div>
      </div>

      {/* Selections */}
      <div className="divide-y divide-[#1E2A44]">
        {ticket.selections.map((sel, index) => (
          <div key={`${sel.fixtureId}-${index}`} className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                  <span className="font-mono font-semibold text-[#10F07A]">0{index + 1}.</span>
                  <span className="text-slate-300">{sel.competition}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{sel.kickoffTime}</span>
                </div>
                <div className="mt-1 text-base font-bold text-white">{sel.match}</div>
                <div className="mt-1.5 text-sm text-slate-200">
                  Selection: <strong className="text-[#10F07A]">{sel.market}</strong>
                  <span className="mx-2 text-slate-600">·</span>
                  <span className="text-xs text-slate-400">
                    Confidence: {sel.confidence} ({sel.estimatedProbability}% est.)
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300 max-w-2xl">
                  {sel.reasoning}
                </p>
                <p className="mt-1 text-xs text-slate-500">Risk: {sel.riskNote}</p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#1E2A44]">
                <div className="font-mono text-2xl font-bold tabular-nums text-white">
                  {sel.odds.toFixed(2)}
                </div>
                <div className="text-[11px] text-slate-400 text-right">
                  {sel.oddsVerified ? 'Publicly listed' : 'Source noted'} · {sel.oddsSource}
                </div>
                {sel.citations[0] && (
                  <a
                    href={sel.citations[0].url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[#10F07A] hover:underline"
                  >
                    Source
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Independence & Math Disclaimer */}
      <div className="border-t border-[#1E2A44] bg-[#0B111E] px-5 py-4 space-y-4">
        <p className="text-xs leading-relaxed text-slate-400">
          <strong className="text-slate-200">Calculation note:</strong> Combined odds equal{' '}
          <span className="font-mono tabular-nums text-slate-200">
            {ticket.selections.map((s) => s.odds.toFixed(2)).join(' × ')} = {ticket.combinedOdds.toFixed(2)}
          </span>
          . {ticket.correlationWarning}{' '}
          <strong className="text-amber-300">18+ · Bet Responsibly.</strong>
        </p>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          {onAlternative && (
            <button
              type="button"
              onClick={onAlternative}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-4 py-2 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[40px]"
            >
              Generate Alternative
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2 text-xs font-semibold text-white hover:border-[#10F07A]/50 transition disabled:opacity-60 min-h-[40px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Analysis
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2 text-xs font-semibold text-white hover:border-[#10F07A]/50 transition min-h-[40px]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#10F07A]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Predictions'}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2 text-xs font-semibold text-white hover:border-[#10F07A]/50 transition min-h-[40px]"
          >
            <Share2 className="h-3.5 w-3.5" />
            {shareFeedback || 'Share Ticket'}
          </button>
        </div>

        <SourcesStrip sources={ticket.sources} lastUpdated={ticket.createdAt} />
      </div>
    </div>
  );
};
