import React from 'react';
import { AlertTriangle, ShieldCheck, X } from 'lucide-react';

interface TermsModalProps {
  open: boolean;
  accepted: boolean;
  onAccept: () => void;
  onClose: () => void;
}

export const TermsModal: React.FC<TermsModalProps> = ({
  open,
  accepted,
  onAccept,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0B111E] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#1E2A44] p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/10 font-mono text-xs font-bold text-amber-300">
              18+
            </span>
            <div>
              <h2 id="terms-modal-title" className="text-lg font-bold text-white sm:text-xl">
                Terms of Agreement &amp; Risk Disclosure
              </h2>
              <p className="text-xs text-slate-400">
                Please read carefully before using PUNDIT predictions or VIP subscriptions.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Terms of Agreement"
            className="rounded-lg p-2 text-slate-400 hover:bg-[#141D32] hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 sm:p-6 space-y-4 text-xs leading-relaxed text-slate-300">
          <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <p className="text-amber-100">
              <strong>Important Notice:</strong> Predictions on PUNDIT are powered by multi-factor AI modeling and statistical analysis—they are <strong>NOT 100% accurate</strong>. Football is unpredictable: you <strong>may win or lose</strong> on any selection.
            </p>
          </div>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-white">1. Eligibility (18+ Only)</h3>
            <p>
              By accessing PUNDIT, browsing predictions, or requesting any VIP plan, you confirm that you are <strong>at least 18 years of age</strong> (or the legal age for sports wagering in your country/state, whichever is higher).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-white">2. Probabilistic Analysis — Not Guaranteed Outcomes</h3>
            <p>
              Our AI engine combines team form, league standings, head-to-head patterns, assigned referee information, live venue weather, market odds, and Poisson expected-goals modeling. Even with deep analysis, upsets, red cards, injuries, weather swings, and late goals happen. Nothing on this site is a guarantee of profit or winning streaks.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-white">3. No Liability for Losses</h3>
            <p>
              PUNDIT is strictly an informational sports intelligence platform—not a bookmaker or financial adviser. <strong>Nobody, including the site owners, creators, analysts, administrators, partners, or hosting providers, is responsible or liable for any betting losses, lost stakes, or financial decisions</strong> made using our free board, accumulator tools, weekly pools, or VIP tiers. Every wager you place is solely at your own discretion and risk.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-white">4. Responsible Play</h3>
            <p>
              Only wager money you can comfortably afford to lose. Never chase losses, borrow money to bet, or treat football predictions as a guaranteed source of income. If gambling stops feeling enjoyable, pause immediately and seek local support.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-white">5. VIP Subscriptions &amp; Review Hold</h3>
            <p>
              VIP tiers start from ₦10,000 (Monthly) and grant access to expanded analytical briefings, shortlists, and tools. After payment receipt upload, verification remains pending for a minimum of 2 hours before an unlocking code is emailed. Because digital intelligence access is delivered upon activation, payments are for informational service access only and do not insure or refund betting outcomes.
            </p>
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t border-[#1E2A44] bg-[#070B14] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 text-[#10F07A]" />
            {accepted ? 'You have accepted these Terms (18+).' : 'Required before placing wagers or buying VIP.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white min-h-[40px]"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="rounded-lg bg-[#10F07A] px-5 py-2 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[40px]"
            >
              {accepted ? 'Acknowledged (18+)' : 'I Am 18+ & Agree'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
