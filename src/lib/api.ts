import type {
  AccumulatorTicket,
  ChatMessage,
  FixturePrediction,
  FixturesResponse,
  NewsResponse,
  PerformanceResponse,
  PublicConfig,
  SourceCitation,
  TeamAnalysis,
  TicketTier,
  WeeklyPoolsResponse,
} from '../shared/types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function getPublicConfig(): Promise<PublicConfig> {
  return fetchJson<PublicConfig>('/api/config/public');
}

export function getFixtures(params: { date?: string; league?: string; refresh?: boolean } = {}): Promise<FixturesResponse> {
  const sp = new URLSearchParams();
  if (params.date) sp.set('date', params.date);
  if (params.league) sp.set('league', params.league);
  if (params.refresh) sp.set('refresh', 'true');
  return fetchJson<FixturesResponse>(`/api/fixtures?${sp.toString()}`);
}

export function generateTicket(body: {
  tier: TicketTier;
  date?: string;
  excludeFixtureIds?: string[];
  refresh?: boolean;
}): Promise<AccumulatorTicket> {
  return fetchJson<AccumulatorTicket>('/api/predictions/ticket', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function analyzeMyGames(
  fixtures: Array<{ raw: string; userOdds?: number | null }>
): Promise<{ fixtures: FixturePrediction[]; coverageNote: string; sources: SourceCitation[] }> {
  return fetchJson('/api/predictions/my-games', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fixtures }),
  });
}

export function getWeeklyPools(refresh = false): Promise<WeeklyPoolsResponse> {
  return fetchJson<WeeklyPoolsResponse>(`/api/pools${refresh ? '?refresh=true' : ''}`);
}

export function getFootballNews(league = 'Latest', refresh = false): Promise<NewsResponse> {
  const sp = new URLSearchParams({ league });
  if (refresh) sp.set('refresh', 'true');
  return fetchJson<NewsResponse>(`/api/news?${sp.toString()}`);
}

export function getTeamAnalysis(name: string, refresh = false): Promise<TeamAnalysis> {
  const sp = new URLSearchParams({ name });
  if (refresh) sp.set('refresh', 'true');
  return fetchJson<TeamAnalysis>(`/api/team?${sp.toString()}`);
}

export function getPerformanceLedger(): Promise<PerformanceResponse> {
  return fetchJson<PerformanceResponse>('/api/performance');
}

export interface VipRequestResult {
  status: 'delivered' | 'ready_for_whatsapp' | 'unconfigured';
  delivered: boolean;
  reference: string;
  amountNaira: number;
  amountFormatted: string;
  packageTier: 'Silver VIP' | 'Gold VIP' | 'Premium VIP';
  billingCycle: 'monthly' | 'annual';
  whatsappUrl: string | null;
  paidWhatsappUrl: string | null;
  paymentDetails: {
    bankName: string | null;
    accountName: string | null;
    accountNumber: string | null;
    paymentLink: string | null;
  };
  summaryText: string;
  paidConfirmationText: string;
  message: string;
}

export function submitVipRequest(payload: {
  fullName: string;
  whatsappNumber: string;
  email?: string;
  packageTier: 'Silver VIP' | 'Gold VIP' | 'Premium VIP';
  billingCycle: 'monthly' | 'annual';
  message?: string;
}): Promise<VipRequestResult> {
  return fetchJson<VipRequestResult>('/api/vip/request', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function uploadVipReceipt(payload: {
  reference: string;
  fullName: string;
  whatsappNumber: string;
  email: string;
  packageTier: 'Silver VIP' | 'Gold VIP' | 'Premium VIP';
  billingCycle: 'monthly' | 'annual';
  paidConfirmationText: string;
  receiptFileName: string;
  receiptMimeType: string;
  receiptBase64: string;
}): Promise<import('../shared/types').VipPendingSubmission> {
  return fetchJson('/api/vip/receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function getVipSubmissionStatus(
  reference: string
): Promise<import('../shared/types').VipPendingSubmission> {
  return fetchJson(`/api/vip/status/${encodeURIComponent(reference.trim().toUpperCase())}`);
}

export function unlockVipAccess(payload: {
  codeOrReference: string;
  billingCycle: 'monthly' | 'annual';
}): Promise<import('../shared/types').VipUnlockedSession> {
  return fetchJson('/api/vip/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function askPundit(
  question: string,
  history: ChatMessage[]
): Promise<{ text: string; sources: SourceCitation[] }> {
  return fetchJson('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history }),
  });
}

export function requestDeepAiAnalysis(
  fixture: FixturePrediction
): Promise<import('../shared/types').DeepAiMatchAnalysis> {
  return fetchJson('/api/ai/deep-analysis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fixture }),
  });
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'failed'> {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      // User cancelled share sheet or not permitted in iframe
      if (err instanceof Error && err.name === 'AbortError') return 'shared';
    }
  }
  const ok = await copyTextToClipboard(text);
  return ok ? 'copied' : 'failed';
}
