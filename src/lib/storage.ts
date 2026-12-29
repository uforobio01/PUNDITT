import type { PerformanceRecord, VipPendingSubmission, VipUnlockedSession } from '../shared/types';

const SNAPSHOT_KEY = 'pundit_local_saved_predictions_v1';
const VIP_SESSION_KEY = 'pundit_vip_unlocked_session_v1';
const VIP_PENDING_KEY = 'pundit_vip_pending_submission_v1';

export function getLocalPredictionSnapshots(): PerformanceRecord[] {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Append-only local browser snapshot of predictions viewed/saved by this visitor.
 * Clearly distinguished from the version-controlled public performance ledger.
 */
export function saveLocalPredictionSnapshot(record: Omit<PerformanceRecord, 'id'>): PerformanceRecord[] {
  const current = getLocalPredictionSnapshots();
  const duplicate = current.some(
    (r) =>
      r.match.toLowerCase() === record.match.toLowerCase() &&
      r.market.toLowerCase() === record.market.toLowerCase() &&
      r.publishedAt.slice(0, 10) === record.publishedAt.slice(0, 10)
  );
  if (duplicate) return current;
  const next: PerformanceRecord[] = [
    { ...record, id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
    ...current,
  ].slice(0, 100);
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function getStoredVipSession(): VipUnlockedSession | null {
  try {
    const raw = localStorage.getItem(VIP_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.tier && parsed.reference) return parsed as VipUnlockedSession;
    return null;
  } catch {
    return null;
  }
}

export function saveStoredVipSession(session: VipUnlockedSession): void {
  try {
    localStorage.setItem(VIP_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredVipSession(): void {
  try {
    localStorage.removeItem(VIP_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function getStoredVipPending(): VipPendingSubmission | null {
  try {
    const raw = localStorage.getItem(VIP_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.reference && parsed.eligibleForReleaseAt) {
      return parsed as VipPendingSubmission;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredVipPending(pending: VipPendingSubmission): void {
  try {
    localStorage.setItem(VIP_PENDING_KEY, JSON.stringify(pending));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredVipPending(): void {
  try {
    localStorage.removeItem(VIP_PENDING_KEY);
  } catch {
    // ignore
  }
}

const TERMS_ACCEPTED_KEY = 'pundit_terms_18_accepted_v1';

export function getTermsAccepted(): boolean {
  try {
    return localStorage.getItem(TERMS_ACCEPTED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setTermsAccepted(accepted: boolean): void {
  try {
    if (accepted) localStorage.setItem(TERMS_ACCEPTED_KEY, 'true');
    else localStorage.removeItem(TERMS_ACCEPTED_KEY);
  } catch {
    // ignore
  }
}


