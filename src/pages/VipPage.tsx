import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  AccumulatorTicket,
  BillingCycle,
  FixturesResponse,
  PageRoute,
  PublicConfig,
  VipPendingSubmission,
  VipTierName,
  VipUnlockedSession,
  WeeklyPoolsResponse,
} from '../shared/types';
import {
  DEFAULT_VIP_BANK_DETAILS,
  VIP_PLANS,
  VIP_REVIEW_HOLD_HOURS,
  formatNaira,
  getPlanPriceNaira,
} from '../shared/vipPricing';
import {
  copyTextToClipboard,
  getVipSubmissionStatus,
  submitVipRequest,
  unlockVipAccess,
  uploadVipReceipt,
  type VipRequestResult,
} from '../lib/api';
import {
  clearStoredVipPending,
  clearStoredVipSession,
  getStoredVipPending,
  getStoredVipSession,
  saveStoredVipPending,
  saveStoredVipSession,
} from '../lib/storage';
import { SafeHeroImage, SectionHeader } from '../components/ui';

const VIP_IMAGE = '/src/assets/images/vip_tactical_lounge_1798556685009.jpg';
const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

interface VipPageProps {
  config: PublicConfig | null;
  fixturesData: FixturesResponse | null;
  poolsData: WeeklyPoolsResponse | null;
  featuredTicket: AccumulatorTicket | null;
  onNavigate: (route: PageRoute) => void;
  onGenerateFavourite20: () => void;
  termsAccepted: boolean;
  onOpenTerms: () => void;
  onAcceptTerms: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export const VipPage: React.FC<VipPageProps> = ({
  config,
  fixturesData,
  poolsData,
  featuredTicket,
  onNavigate,
  onGenerateFavourite20,
  termsAccepted,
  onOpenTerms,
  onAcceptTerms,
}) => {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [packageTier, setPackageTier] = useState<VipTierName>('Gold VIP');
  const [fullName, setFullName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VipRequestResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Receipt upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  // Pending 2-hour verification state
  const [pendingSubmission, setPendingSubmission] = useState<VipPendingSubmission | null>(() =>
    getStoredVipPending()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [statusLookupRef, setStatusLookupRef] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Unlock paid subscription state
  const [unlockCode, setUnlockCode] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [vipSession, setVipSession] = useState<VipUnlockedSession | null>(() =>
    getStoredVipSession()
  );

  const selectedPrice = getPlanPriceNaira(packageTier, billingCycle);

  // Active bank details (server config overrides, otherwise owner's OPAY details)
  const bankDetails = useMemo(
    () => ({
      bankName: config?.vipBankName || DEFAULT_VIP_BANK_DETAILS.bankName,
      accountName: config?.vipAccountName || DEFAULT_VIP_BANK_DETAILS.accountName,
      accountNumber: config?.vipAccountNumber || DEFAULT_VIP_BANK_DETAILS.accountNumber,
      paymentLink: config?.vipPaymentLink || '',
    }),
    [config]
  );

  const holdHours = config?.vipReviewHoldHours || VIP_REVIEW_HOLD_HOURS;

  // Tick every second when a pending receipt submission exists
  useEffect(() => {
    if (!pendingSubmission) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [pendingSubmission]);

  // Sync preview object URL cleanup
  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    };
  }, [receiptPreviewUrl]);

  // Hydrate pending status from server once on mount if stored locally
  useEffect(() => {
    const stored = getStoredVipPending();
    if (!stored) return;
    getVipSubmissionStatus(stored.reference)
      .then((fresh) => {
        setPendingSubmission(fresh);
        saveStoredVipPending(fresh);
      })
      .catch(() => {
        // Keep local copy if offline or server restarted
      });
  }, []);

  const remainingMs = pendingSubmission
    ? Math.max(0, new Date(pendingSubmission.eligibleForReleaseAt).getTime() - nowMs)
    : 0;
  const elapsedPct = pendingSubmission
    ? Math.min(
        100,
        Math.max(
          0,
          ((holdHours * 3600_000 - remainingMs) / (holdHours * 3600_000)) * 100
        )
      )
    : 0;

  const copyItem = async (key: string, text: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setReceiptError(null);
    setResult(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (whatsappNumber.trim().length < 7) {
      setError('Please enter a valid WhatsApp phone number.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address so your unlocking code can be emailed after verification.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitVipRequest({
        fullName: fullName.trim(),
        whatsappNumber: whatsappNumber.trim(),
        email: email.trim(),
        packageTier,
        billingCycle,
        message: message.trim(),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate payment confirmation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setReceiptError(null);
    const file = e.target.files?.[0] || null;
    if (!file) {
      setReceiptFile(null);
      if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
      setReceiptPreviewUrl(null);
      return;
    }
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setReceiptError('Only JPG, PNG, WEBP images or PDF payment receipts are accepted.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      setReceiptError('Receipt file is too large. Maximum allowed size is 4 MB.');
      e.target.value = '';
      return;
    }
    if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
    setReceiptFile(file);
    setReceiptPreviewUrl(file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
  };

  const handleUploadReceipt = async () => {
    if (!result) return;
    setReceiptError(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setReceiptError('Please enter the email address where your unlocking code should be sent.');
      return;
    }
    if (!receiptFile) {
      setReceiptError('Please select your payment receipt (screenshot image or PDF) before submitting.');
      return;
    }

    setReceiptBusy(true);
    try {
      const base64 = await readFileAsBase64(receiptFile);
      const pending = await uploadVipReceipt({
        reference: result.reference,
        fullName: fullName.trim(),
        whatsappNumber: whatsappNumber.trim(),
        email: email.trim(),
        packageTier: result.packageTier,
        billingCycle: result.billingCycle,
        paidConfirmationText: result.paidConfirmationText,
        receiptFileName: receiptFile.name,
        receiptMimeType: receiptFile.type,
        receiptBase64: base64,
      });
      setPendingSubmission(pending);
      saveStoredVipPending(pending);
      setNowMs(Date.now());
      setReceiptFile(null);
      if (receiptPreviewUrl) URL.revokeObjectURL(receiptPreviewUrl);
      setReceiptPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : 'Unable to upload receipt right now.');
    } finally {
      setReceiptBusy(false);
    }
  };

  const handleRefreshStatus = async (refOverride?: string) => {
    const targetRef = (refOverride || pendingSubmission?.reference || statusLookupRef).trim().toUpperCase();
    setStatusError(null);
    if (!/^PND-[A-F0-9]{6}$/.test(targetRef)) {
      setStatusError('Enter a valid payment reference (e.g. PND-E03FC2).');
      return;
    }
    setStatusBusy(true);
    try {
      const fresh = await getVipSubmissionStatus(targetRef);
      setPendingSubmission(fresh);
      saveStoredVipPending(fresh);
      setNowMs(Date.now());
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Could not fetch reference status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const handleClearPending = () => {
    clearStoredVipPending();
    setPendingSubmission(null);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    if (unlockCode.trim().length < 4) {
      setUnlockError('Enter the unlocking code emailed to you after payment verification.');
      return;
    }
    setUnlockBusy(true);
    try {
      const session = await unlockVipAccess({
        codeOrReference: unlockCode.trim(),
        billingCycle,
      });
      saveStoredVipSession(session);
      setVipSession(session);
      setUnlockCode('');
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : 'Unable to verify activation code right now.'
      );
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleLock = () => {
    clearStoredVipSession();
    setVipSession(null);
  };

  // Live briefings shown inside the unlocked VIP workspace
  const topShortlist = useMemo(() => {
    const list = fixturesData?.fixtures ?? [];
    return list
      .filter((f) => f.status !== 'completed' && f.estimatedProbability !== null)
      .sort((a, b) => (b.estimatedProbability ?? 0) - (a.estimatedProbability ?? 0))
      .slice(0, 6);
  }, [fixturesData]);

  const highEdgeOpportunities = useMemo(() => {
    const list = fixturesData?.fixtures ?? [];
    const items: Array<{
      id: string;
      match: string;
      competition: string;
      selection: string;
      odds: number;
      estProb: number;
      edgePct: number;
    }> = [];

    for (const f of list) {
      if (f.status === 'completed') continue;
      for (const m of f.availableMarkets) {
        if (m.odds && m.modelEdge !== null && m.modelEdge >= 0.025) {
          items.push({
            id: `${f.id}-${m.selection}`,
            match: `${f.homeTeam} vs ${f.awayTeam}`,
            competition: f.competition,
            selection: m.selection,
            odds: m.odds,
            estProb: Math.round(m.estimatedProbability * 100),
            edgePct: Number((m.modelEdge * 100).toFixed(1)),
          });
        }
      }
    }

    return items.sort((a, b) => b.edgePct - a.edgePct).slice(0, 8);
  }, [fixturesData]);

  const poolsHighlights = useMemo(() => {
    const all = poolsData?.fixtures ?? [];
    return {
      homes: all.filter((f) => f.category === 'Strong Home').slice(0, 5),
      draws: all.filter((f) => f.category === 'Potential Draw').slice(0, 4),
    };
  }, [poolsData]);

  const tierRank = (t: VipTierName) => (t === 'Premium VIP' ? 3 : t === 'Gold VIP' ? 2 : 1);
  const activeRank = vipSession ? tierRank(vipSession.tier) : 0;

  return (
    <div className="space-y-8 pb-10">
      <SectionHeader
        title="VIP Access & Subscriptions"
        subtitle="Select your plan starting from ₦10,000 to view the OPAY transfer details immediately. Upload your payment receipt for a minimum 2-hour verification hold before your unlocking code is sent to your email."
      />

      {/* Visual Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0B111E]">
        <SafeHeroImage
          src={VIP_IMAGE}
          alt="Executive football analytics lounge overlooking a night stadium pitch"
          className="h-52 w-full object-cover opacity-55 sm:h-60"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B14] via-[#070B14]/65 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="font-mono text-xs text-[#10F07A]">Monthly &amp; Annual Plans · From ₦10,000</div>
            <h3 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
              Deeper Data. Direct Access.
            </h3>
          </div>
          {vipSession && (
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#10F07A]">
              <ShieldCheck className="h-4 w-4" />
              Active: {vipSession.tier} ({vipSession.billingCycle === 'annual' ? 'Annual' : 'Monthly'})
            </div>
          )}
        </div>
      </div>

      {/* UNLOCKED SUBSCRIPTION WORKSPACE */}
      {vipSession && (
        <section className="rounded-2xl border border-[#10F07A]/50 bg-[#0C1724] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col gap-4 border-b border-[#1E2A44] pb-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="font-mono text-xs text-[#10F07A]">
                Verified Reference: {vipSession.reference} ·{' '}
                {vipSession.verifiedBy === 'paystack' ? 'Paystack Verified' : 'Admin Code Verified'}
              </div>
              <h3 className="mt-1 text-2xl font-bold text-white">
                {vipSession.tier} Workspace Open
              </h3>
              <p className="mt-1.5 text-xs text-slate-300 max-w-2xl">
                {vipSession.confirmationMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLock}
              className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white transition min-h-[40px] shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit / Change Tier
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Daily High-Probability Shortlist</h4>
                <button
                  type="button"
                  onClick={() => onNavigate('predictions')}
                  className="text-xs font-semibold text-[#10F07A] hover:underline"
                >
                  All Matches
                </button>
              </div>
              {topShortlist.length > 0 ? (
                <div className="divide-y divide-[#1E2A44] rounded-xl border border-[#1E2A44] bg-[#070B14]">
                  {topShortlist.map((f) => (
                    <div key={f.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">
                          {f.homeTeam} vs {f.awayTeam}
                        </div>
                        <div className="text-slate-400">
                          {f.competition} · {f.selectedMarket}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-bold text-[#10F07A]">{f.estimatedProbability}%</div>
                        <div className="text-[11px] text-slate-400">
                          {f.selectedOdds ? f.selectedOdds.toFixed(2) : '—'}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">Load live matches from Today&apos;s Predictions to populate this shortlist.</p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Weekly Pools Highlights</h4>
                <button
                  type="button"
                  onClick={() => onNavigate('pools')}
                  className="text-xs font-semibold text-[#10F07A] hover:underline"
                >
                  Full Coupon
                </button>
              </div>
              <div className="rounded-xl border border-[#1E2A44] bg-[#070B14] p-4 space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-200">Top Strong Homes</div>
                  <div className="mt-1 space-y-1 text-slate-400">
                    {poolsHighlights.homes.length > 0
                      ? poolsHighlights.homes.map((p) => (
                          <div key={p.fixtureNumber} className="flex justify-between gap-2">
                            <span className="truncate text-white">
                              #{p.fixtureNumber} {p.homeTeam} vs {p.awayTeam}
                            </span>
                            <span className="font-mono text-[#10F07A]">{p.estimatedProb ?? '—'}%</span>
                          </div>
                        ))
                      : 'Open Weekly Pools to load live coupon.'}
                  </div>
                </div>
                <div className="border-t border-[#1E2A44] pt-2.5">
                  <div className="font-semibold text-amber-300">Draw Watchlist</div>
                  <div className="mt-1 space-y-1 text-slate-400">
                    {poolsHighlights.draws.length > 0
                      ? poolsHighlights.draws.map((p) => (
                          <div key={p.fixtureNumber} className="flex justify-between gap-2">
                            <span className="truncate text-white">
                              #{p.fixtureNumber} {p.homeTeam} vs {p.awayTeam}
                            </span>
                            <span className="font-mono text-amber-300">X · {p.estimatedProb ?? '—'}%</span>
                          </div>
                        ))
                      : 'No draw candidates in current window.'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {activeRank >= 2 && (
            <div className="border-t border-[#1E2A44] pt-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-white">
                    {vipSession.tier} Priority Accumulator Brief
                  </h4>
                  <p className="text-xs text-slate-400">
                    Live Favourite 20 &amp; multi-market odds view unlocked for Gold &amp; Premium subscribers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onGenerateFavourite20();
                    onNavigate('favourite-20');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-4 py-2 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[38px]"
                >
                  {featuredTicket && !featuredTicket.insufficient
                    ? `Open ${featuredTicket.combinedOdds.toFixed(2)} Ticket`
                    : 'Generate Favourite 20'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {activeRank >= 3 && (
            <div className="border-t border-[#1E2A44] pt-6 space-y-3">
              <h4 className="text-sm font-bold text-white">
                Premium Poisson Value-Edge Scanner
              </h4>
              {highEdgeOpportunities.length > 0 ? (
                <div className="overflow-x-auto rounded-xl border border-[#1E2A44] bg-[#070B14]">
                  <table className="w-full min-w-[520px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#1E2A44] text-slate-400">
                        <th className="py-2.5 px-3 font-medium">Match</th>
                        <th className="py-2.5 pr-3 font-medium">Market</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Odds</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Est. Prob</th>
                        <th className="py-2.5 pr-3 text-right font-medium">Model Edge</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E2A44]/50">
                      {highEdgeOpportunities.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-white">{row.match}</div>
                            <div className="text-[11px] text-slate-500">{row.competition}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-200">{row.selection}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-white">
                            {row.odds.toFixed(2)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-300">
                            {row.estProb}%
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-bold tabular-nums text-[#10F07A]">
                            +{row.edgePct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  No positive-edge opportunities above +2.5% detected in the current snapshot. Refresh Today&apos;s Predictions to re-scan.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* LIVE 2-HOUR PENDING VERIFICATION BANNER */}
      {pendingSubmission && (
        <section className="rounded-2xl border border-amber-400/45 bg-[#15130B] p-6 sm:p-7 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
                <Clock className="h-4 w-4" />
                {remainingMs > 0
                  ? `PENDING VERIFICATION · Minimum ${holdHours}-Hour Hold`
                  : '2-Hour Hold Complete · Ready for Email Dispatch'}
              </div>
              <h3 className="text-xl font-bold text-white">
                {pendingSubmission.packageTier} ({pendingSubmission.amountFormatted}) — Ref{' '}
                <span className="font-mono text-[#10F07A]">{pendingSubmission.reference}</span>
              </h3>
              <p className="text-xs leading-relaxed text-slate-300 max-w-2xl">
                {pendingSubmission.message}
              </p>
            </div>

            <div className="rounded-xl border border-amber-400/35 bg-[#070B14] px-4 py-3 text-center shrink-0 min-w-[148px]">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {remainingMs > 0 ? 'Hold Time Left' : 'Hold Elapsed'}
              </div>
              <div className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums text-amber-300">
                {remainingMs > 0 ? formatCountdown(remainingMs) : '00:00:00'}
              </div>
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-[#070B14]">
            <div
              className="h-full bg-amber-400 transition-all duration-700"
              style={{ width: `${elapsedPct}%` }}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3">
              <div className="flex items-center gap-1.5 text-slate-400">
                <FileCheck2 className="h-3.5 w-3.5 text-[#10F07A]" />
                Receipt Uploaded
              </div>
              <div className="mt-1 truncate font-semibold text-white">
                {pendingSubmission.receiptFileName}
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3">
              <div className="flex items-center gap-1.5 text-slate-400">
                <Mail className="h-3.5 w-3.5 text-[#10F07A]" />
                Unlock Code Email
              </div>
              <div className="mt-1 truncate font-mono text-white">
                {pendingSubmission.emailMasked}
              </div>
            </div>
            <div className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3">
              <div className="text-slate-400">Earliest Release Time</div>
              <div className="mt-1 font-mono text-white">
                {new Date(pendingSubmission.eligibleForReleaseAt).toLocaleString()}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => handleRefreshStatus(pendingSubmission.reference)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#141D32] px-3.5 py-2 text-xs font-semibold text-white hover:border-amber-400/50 transition min-h-[38px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${statusBusy ? 'animate-spin' : ''}`} />
              {statusBusy ? 'Checking…' : 'Refresh Status'}
            </button>
            <button
              type="button"
              onClick={handleClearPending}
              className="text-xs font-semibold text-slate-400 hover:text-white transition"
            >
              Dismiss Tracker
            </button>
          </div>
          {pendingSubmission.emailDispatchMode === 'webhook' && (
            <p className="text-[11px] text-[#10F07A]/90">
              Confirmation details have been sent to the administrator form endpoint. After the {holdHours}-hour pending review completes, your unlocking code will be emailed to {pendingSubmission.emailMasked}.
            </p>
          )}
          {pendingSubmission.emailDispatchMode === 'manual_admin' && (
            <p className="text-[11px] text-amber-200/80">
              Note: Could not reach the email/form endpoint just now, so your receipt is saved locally on the server for administrator review and emailing after the {holdHours}-hour hold completes.
            </p>
          )}
        </section>
      )}

      {/* BILLING CYCLE TOGGLE */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-xl font-bold text-white">1. Choose Plan &amp; Billing Cycle</h3>
          <p className="text-xs text-slate-400">
            Save 2 months free when you subscribe annually. Bank details appear immediately below.
          </p>
        </div>

        <div
          role="group"
          aria-label="Billing cycle"
          className="inline-flex items-center gap-1 rounded-xl border border-[#1E2A44] bg-[#0E1525] p-1 self-start sm:self-auto"
        >
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition min-h-[38px] whitespace-nowrap ${
              billingCycle === 'monthly'
                ? 'bg-[#10F07A] text-[#04160C]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('annual')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition min-h-[38px] whitespace-nowrap ${
              billingCycle === 'annual'
                ? 'bg-[#10F07A] text-[#04160C]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Annually · Save 17%
          </button>
        </div>
      </div>

      {/* Membership Cards */}
      <div className="grid gap-5 lg:grid-cols-3">
        {VIP_PLANS.map((pkg) => {
          const selected = packageTier === pkg.name;
          const displayPrice = billingCycle === 'annual' ? pkg.annualNaira : pkg.monthlyNaira;
          return (
            <div
              key={pkg.name}
              className={`flex flex-col justify-between rounded-2xl border p-6 transition ${
                selected
                  ? 'border-[#10F07A] bg-[#0E1826]'
                  : 'border-[#1E2A44] bg-[#0E1525]'
              }`}
            >
              <div>
                <div className="text-xs text-slate-400">{pkg.audience}</div>
                <h3 className="mt-1 text-2xl font-bold text-white">{pkg.name}</h3>

                <div className="mt-4 flex items-baseline gap-1.5 border-b border-[#1E2A44] pb-4">
                  <span className="font-mono text-3xl font-extrabold tabular-nums text-[#10F07A]">
                    {formatNaira(displayPrice)}
                  </span>
                  <span className="text-xs text-slate-400">
                    / {billingCycle === 'annual' ? 'year' : 'month'}
                  </span>
                </div>
                {billingCycle === 'annual' ? (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Save {formatNaira(pkg.annualSavingsNaira)} compared to 12 monthly payments.
                  </p>
                ) : (
                  <p className="mt-2 text-[11px] text-slate-400">
                    Or {formatNaira(pkg.annualNaira)}/year (2 months free).
                  </p>
                )}

                <ul className="mt-5 space-y-2.5 text-sm text-slate-300">
                  {pkg.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#10F07A]" aria-hidden="true" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPackageTier(pkg.name);
                  setResult(null);
                  document.getElementById('vip-bank-card')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`mt-6 w-full rounded-lg py-2.5 text-xs font-bold transition min-h-[44px] ${
                  selected
                    ? 'bg-[#10F07A] text-[#04160C]'
                    : 'border border-[#1E2A44] bg-[#141D32] text-white hover:border-[#10F07A]/50'
                }`}
              >
                {selected
                  ? `Selected · ${formatNaira(displayPrice)}`
                  : `Choose ${pkg.name} · ${formatNaira(displayPrice)}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* IMMEDIATE BANK TRANSFER CARD (APPEARS ON PLAN SELECTION) */}
      <section
        id="vip-bank-card"
        className="rounded-2xl border border-[#10F07A]/45 bg-[#0C1724] p-6 sm:p-7"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 font-mono text-xs font-bold text-[#10F07A]">
              <Building2 className="h-4 w-4" />
              Official Bank Transfer Details
            </div>
            <h3 className="text-2xl font-bold text-white">
              Transfer {formatNaira(selectedPrice)} for {packageTier} ({billingCycle === 'annual' ? 'Annual' : 'Monthly'})
            </h3>
            <p className="text-xs text-slate-300">
              Make your transfer to the account below, then generate your confirmation message and upload your payment receipt in Step 2.
            </p>
          </div>

          <div className="rounded-xl border border-[#1E2A44] bg-[#070B14] p-4 sm:min-w-[320px] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-400">Account Name</span>
              <span className="font-bold text-white tracking-wide">{bankDetails.accountName}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-400">Bank</span>
              <span className="font-bold text-[#10F07A]">{bankDetails.bankName}</span>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-[#1E2A44] pt-2.5">
              <div>
                <div className="text-[10px] text-slate-400 uppercase">Account Number</div>
                <div className="font-mono text-xl font-extrabold tracking-wider text-white tabular-nums">
                  {bankDetails.accountNumber}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copyItem('top-acct', bankDetails.accountNumber)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#10F07A] px-3 py-2 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[38px]"
              >
                {copiedKey === 'top-acct' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'top-acct' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-[#1E2A44] pt-2.5">
              <span className="text-slate-400">Exact Amount</span>
              <span className="font-mono text-sm font-bold text-white tabular-nums">
                {formatNaira(selectedPrice)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Step 2 & Step 3 Grid */}
      <div className="grid gap-6 lg:grid-cols-2 items-start">
        {/* STEP 2: PAYMENT CONFIRMATION + RECEIPT UPLOAD */}
        <section
          id="vip-form"
          className="rounded-2xl border border-[#1E2A44] bg-[#0E1525] p-6 sm:p-7"
        >
          <h3 className="text-xl font-bold text-white">2. Confirm Payment &amp; Upload Receipt</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            After transferring <strong className="text-slate-200">{formatNaira(selectedPrice)}</strong> to{' '}
            <strong className="text-slate-200">
              {bankDetails.accountName} · {bankDetails.bankName} · {bankDetails.accountNumber}
            </strong>
            , enter your details below to generate your confirmation message and upload your receipt. Verification stays <strong className="text-amber-300">pending for at least {holdHours} hours</strong> before your unlocking code is emailed.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="vip-name" className="block text-xs font-semibold text-slate-300">
                  Full Name *
                </label>
                <input
                  id="vip-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. UFORO ETIM"
                  className="mt-1.5 w-full rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
                />
              </div>

              <div>
                <label htmlFor="vip-wa" className="block text-xs font-semibold text-slate-300">
                  WhatsApp Number *
                </label>
                <input
                  id="vip-wa"
                  type="tel"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="e.g. 08064665910"
                  className="mt-1.5 w-full rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="vip-email" className="block text-xs font-semibold text-slate-300">
                Email Address (for Unlocking Code) *
              </label>
              <input
                id="vip-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="vip-package" className="block text-xs font-semibold text-slate-300">
                  Selected Package *
                </label>
                <select
                  id="vip-package"
                  value={packageTier}
                  onChange={(e) => {
                    setPackageTier(e.target.value as VipTierName);
                    setResult(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:border-[#10F07A] focus:outline-none min-h-[44px]"
                >
                  <option value="Silver VIP">Silver VIP</option>
                  <option value="Gold VIP">Gold VIP</option>
                  <option value="Premium VIP">Premium VIP</option>
                </select>
              </div>

              <div>
                <label htmlFor="vip-cycle" className="block text-xs font-semibold text-slate-300">
                  Billing Cycle *
                </label>
                <select
                  id="vip-cycle"
                  value={billingCycle}
                  onChange={(e) => {
                    setBillingCycle(e.target.value as BillingCycle);
                    setResult(null);
                  }}
                  className="mt-1.5 w-full rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2.5 text-sm text-white focus:border-[#10F07A] focus:outline-none min-h-[44px]"
                >
                  <option value="monthly">Monthly ({formatNaira(getPlanPriceNaira(packageTier, 'monthly'))})</option>
                  <option value="annual">Annually ({formatNaira(getPlanPriceNaira(packageTier, 'annual'))})</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="vip-message" className="block text-xs font-semibold text-slate-300">
                Sender Account Name / Note (optional)
              </label>
              <textarea
                id="vip-message"
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="e.g. Paid from my OPAY / GTBank account..."
                className="mt-1.5 w-full rounded-lg border border-[#1E2A44] bg-[#070B14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-[#1E2A44] bg-[#070B14] p-3 text-[11px] leading-relaxed text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => {
                  if (e.target.checked) onAcceptTerms();
                }}
                required
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#10F07A]"
              />
              <span>
                I confirm I am <strong>18+</strong>, understand predictions are <strong>not 100% guaranteed</strong> (I may win or lose), and agree neither PUNDIT nor its owners are liable for losses.{' '}
                <button
                  type="button"
                  onClick={onOpenTerms}
                  className="font-semibold text-[#10F07A] underline hover:text-white"
                >
                  Read Terms of Agreement
                </button>
              </span>
            </label>

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !termsAccepted}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#10F07A] px-6 py-3.5 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[48px]"
            >
              <Send className="h-4 w-4" />
              {submitting
                ? 'Generating Confirmation…'
                : `I Have Paid · Generate Confirmation (${formatNaira(selectedPrice)})`}
            </button>
          </form>

          {/* Payment Confirmation Message + Receipt Upload */}
          {result && (
            <div className="mt-6 rounded-xl border border-[#10F07A]/35 bg-[#0B111E] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#10F07A]">
                  Payment Confirmation Message
                </span>
                <span className="font-mono text-xs text-slate-300">Ref: {result.reference}</span>
              </div>

              <pre className="rounded-lg border border-[#1E2A44] bg-[#070B14] p-3.5 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                {result.paidConfirmationText}
              </pre>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyItem('paid', result.paidConfirmationText)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#141D32] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#10F07A]/50 min-h-[38px]"
                >
                  {copiedKey === 'paid' ? (
                    <Check className="h-3.5 w-3.5 text-[#10F07A]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === 'paid' ? 'Copied Message' : 'Copy Confirmation'}
                </button>
                {result.paidWhatsappUrl && (
                  <a
                    href={result.paidWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#10F07A]/40 bg-[#10F07A]/15 px-3.5 py-2 text-xs font-semibold text-[#10F07A] hover:bg-[#10F07A]/25 min-h-[38px]"
                  >
                    Send on WhatsApp
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              {/* Receipt Upload Box */}
              <div className="border-t border-[#1E2A44] pt-4 space-y-3">
                <div>
                  <div className="text-sm font-bold text-white">Upload Payment Receipt</div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Attach your OPAY transfer screenshot or PDF receipt (max 4 MB). Once uploaded, your request stays <strong className="text-amber-300">pending for at least {holdHours} hours</strong> before your unlocking code is emailed to <strong className="text-slate-200">{email}</strong>.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  id="vip-receipt-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#1E2A44] bg-[#070B14] px-4 py-5 text-center hover:border-[#10F07A]/60 transition"
                >
                  <Upload className="h-5 w-5 text-[#10F07A]" />
                  <span className="text-xs font-semibold text-white">
                    {receiptFile ? receiptFile.name : 'Tap to Choose Payment Receipt (JPG, PNG, WEBP, PDF)'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {receiptFile
                      ? `${Math.max(1, Math.round(receiptFile.size / 1024))} KB selected — click to replace`
                      : 'Maximum file size: 4 MB'}
                  </span>
                </button>

                {receiptPreviewUrl && (
                  <div className="overflow-hidden rounded-lg border border-[#1E2A44] bg-[#070B14] p-2">
                    <img
                      src={receiptPreviewUrl}
                      alt="Selected payment receipt preview"
                      className="mx-auto max-h-48 rounded object-contain"
                    />
                  </div>
                )}

                {receiptError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                    {receiptError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={receiptBusy || !receiptFile}
                  onClick={handleUploadReceipt}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-5 py-3 text-xs font-bold text-[#140E02] hover:bg-amber-300 transition disabled:opacity-50 min-h-[44px]"
                >
                  <Upload className="h-4 w-4" />
                  {receiptBusy
                    ? 'Uploading Receipt & Starting Review…'
                    : `Submit Receipt & Start ${holdHours}-Hour Verification`}
                </button>
              </div>
            </div>
          )}
        </section>

        {/* STEP 3: CHECK PENDING STATUS + UNLOCK WITH EMAILED CODE */}
        <section className="rounded-2xl border border-[#1E2A44] bg-[#0E1525] p-6 sm:p-7 space-y-6">
          {/* Reference Status Checker */}
          <div className="space-y-3 border-b border-[#1E2A44] pb-6">
            <div>
              <h3 className="text-xl font-bold text-white">3. Track Pending Verification</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                Already uploaded your receipt? Check your 2-hour pending hold countdown using your reference ID.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={statusLookupRef}
                  onChange={(e) => setStatusLookupRef(e.target.value.toUpperCase())}
                  placeholder="e.g. PND-E03FC2"
                  className="w-full rounded-lg border border-[#1E2A44] bg-[#070B14] py-2.5 pl-9 pr-3 font-mono text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
                />
              </div>
              <button
                type="button"
                disabled={statusBusy}
                onClick={() => handleRefreshStatus(statusLookupRef)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2.5 text-xs font-semibold text-white hover:border-[#10F07A]/50 min-h-[44px] shrink-0"
              >
                <Clock className="h-3.5 w-3.5 text-amber-300" />
                {statusBusy ? 'Checking…' : 'Check Status'}
              </button>
            </div>
            {statusError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                {statusError}
              </div>
            )}
          </div>

          {/* Unlock Paid Subscription */}
          <div className="space-y-4">
            <div>
              <h3 className="text-xl font-bold text-white">4. Open Paid Subscription</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Once the {holdHours}-hour review finishes and your{' '}
                <strong className="text-slate-200">unlocking code</strong> arrives in your email, enter it below to open your exact paid subscription tier—no login or password needed.
              </p>
            </div>

            <form onSubmit={handleUnlock} className="space-y-4">
              <div>
                <label htmlFor="vip-unlock-code" className="block text-xs font-semibold text-slate-300">
                  Emailed Unlocking Code
                </label>
                <div className="relative mt-1.5">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="vip-unlock-code"
                    type="text"
                    value={unlockCode}
                    onChange={(e) => setUnlockCode(e.target.value)}
                    placeholder="Enter code sent to your email..."
                    className="w-full rounded-lg border border-[#1E2A44] bg-[#070B14] py-2.5 pl-9 pr-3 font-mono text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
                  />
                </div>
              </div>

              {unlockError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                  {unlockError}
                </div>
              )}

              <button
                type="submit"
                disabled={unlockBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#10F07A]/50 bg-[#10F07A]/15 px-6 py-3.5 text-sm font-bold text-[#10F07A] hover:bg-[#10F07A]/25 transition disabled:opacity-60 min-h-[48px]"
              >
                <Lock className="h-4 w-4" />
                {unlockBusy ? 'Verifying Code…' : 'Verify & Open My Subscription'}
              </button>
            </form>
          </div>

          <div className="border-t border-[#1E2A44] pt-4 space-y-2 text-xs text-slate-400">
            <div className="font-semibold text-slate-200">How activation works</div>
            <ol className="space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Pick Monthly (from ₦10,000) or Annual (from ₦100,000) — OPAY bank details appear immediately.</li>
              <li>Transfer to {bankDetails.accountName} ({bankDetails.bankName} — {bankDetails.accountNumber}).</li>
              <li>Enter your details &amp; email to generate the payment confirmation message.</li>
              <li>Upload your payment receipt — status stays pending for at least {holdHours} hours during verification.</li>
              <li>After review, enter the unlocking code emailed to you above to open your paid tier.</li>
            </ol>
          </div>
        </section>
      </div>

      <div className="flex items-start gap-3 max-w-2xl text-xs text-slate-400">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/10 font-mono text-[11px] font-bold text-amber-300">
          18+
        </span>
        <p className="leading-relaxed">
          <strong className="text-slate-200">Bet Responsibly.</strong> PUNDIT provides statistical football analysis and informational estimates only. No membership tier guarantees betting profits, winning streaks, or risk-free returns.
        </p>
      </div>
    </div>
  );
};
