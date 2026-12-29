import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import {
  askPunditWithLiveContext,
  fetchGroundedTeamAnalysis,
  generateAccumulatorTicket,
} from './src/server/geminiService';
import {
  fetchLiveFixtures,
  fetchLiveNews,
  fetchLiveTeamAnalysis,
  fetchLiveWeeklyPools,
  resolveUserFixturesLive,
} from './src/server/liveFootballClient';
import { runDeepAiMatchAnalysis } from './src/server/matchContextService';
import type {
  BillingCycle,
  FixturesResponse,
  NewsResponse,
  PerformanceRecord,
  PerformanceResponse,
  PublicConfig,
  SourceCitation,
  TeamAnalysis,
  TicketTier,
  VipPendingSubmission,
  VipReviewStatus,
  VipTierName,
  VipUnlockedSession,
  WeeklyPoolsResponse,
} from './src/shared/types';
import { sanitizeHttpUrl } from './src/server/statsEngine';
import {
  DEFAULT_VIP_BANK_DETAILS,
  VIP_REVIEW_HOLD_HOURS,
  VIP_REVIEW_HOLD_MS,
  formatNaira,
  getPlanPriceNaira,
} from './src/shared/vipPricing';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Simple in-memory TTL cache (public sports feeds only, no user data)
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry<any>>();
function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}
function setCached<T>(key: string, value: T, ttlMs: number): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

// Sliding-window rate limiter per IP
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
    const key = `${ip}:${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests in a short window. Please wait a few seconds before trying again.',
      });
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getFriendlyApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      message: 'The AI assistant needs a GEMINI_API_KEY configured in server environment secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI rate limit reached momentarily. Live football match and pool feeds remain available.',
    };
  }
  return {
    status: 502,
    message: raw.length > 220 ? 'Unable to reach live football data sources right now.' : raw,
  };
}

async function getOrLoadFixtures(dateParam: string, leagueParam: string, refresh = false): Promise<FixturesResponse> {
  const cacheKey = `fixtures:${dateParam}:${leagueParam.toLowerCase()}`;
  if (!refresh) {
    const cached = getCached<FixturesResponse>(cacheKey);
    if (cached && cached.fixtures.length > 0) return cached;
  }
  const data = await fetchLiveFixtures(dateParam, leagueParam);
  setCached(cacheKey, data, 5 * 60_000);
  return data;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  function getVipBankDetails() {
    const bankName = (process.env.VIP_BANK_NAME || '').trim() || DEFAULT_VIP_BANK_DETAILS.bankName;
    const accountName = (process.env.VIP_ACCOUNT_NAME || '').trim() || DEFAULT_VIP_BANK_DETAILS.accountName;
    const accountNumber = (process.env.VIP_ACCOUNT_NUMBER || '').trim() || DEFAULT_VIP_BANK_DETAILS.accountNumber;
    return { bankName, accountName, accountNumber };
  }

  const DEFAULT_VIP_FORMSPREE_URL = 'https://formspree.io/f/xzegoobn';

  function getVipFormEndpoint(): string | null {
    return sanitizeHttpUrl(process.env.VIP_WEBHOOK_URL) || DEFAULT_VIP_FORMSPREE_URL;
  }

  function hasResendEmailConfig(): boolean {
    return Boolean(
      (process.env.RESEND_API_KEY || '').trim() && (process.env.VIP_FROM_EMAIL || '').trim()
    );
  }

  // Public non-secret configuration endpoint
  app.get('/api/config/public', (_req, res) => {
    const rawWa = (process.env.ADMIN_WHATSAPP_NUMBER || '').replace(/[^\d]/g, '');
    const { bankName, accountName, accountNumber } = getVipBankDetails();
    const paymentLink = sanitizeHttpUrl(process.env.VIP_PAYMENT_LINK) || '';
    const hasAccessCodes = Boolean((process.env.VIP_ACCESS_CODES || '').trim());
    const hasPaystack = Boolean((process.env.PAYSTACK_SECRET_KEY || '').trim());
    const hasEmailWebhook = Boolean(getVipFormEndpoint());

    const config: PublicConfig = {
      adminWhatsAppConfigured: rawWa.length >= 8,
      adminWhatsAppNumber: rawWa.length >= 8 ? rawWa : '',
      emailWebhookConfigured: hasEmailWebhook,
      externalFootballApiConfigured: true, // ESPN public feed active
      oddsApiConfigured: true, // DraftKings public odds active via scoreboard
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      serverDate: getTodayIsoDate(),
      vipPaymentConfigured: true,
      vipBankName: bankName,
      vipAccountName: accountName,
      vipAccountNumber: accountNumber,
      vipPaymentLink: paymentLink,
      vipPaystackVerificationEnabled: hasPaystack,
      vipAccessCodesEnabled: hasAccessCodes,
      vipEmailDeliveryConfigured: hasResendEmailConfig() || hasEmailWebhook,
      vipReviewHoldHours: VIP_REVIEW_HOLD_HOURS,
    };
    res.json(config);
  });

  // Daily fixtures & predictions (LIVE direct public football API + Dixon-Coles Poisson)
  app.get('/api/fixtures', rateLimit(60, 60_000), async (req, res) => {
    try {
      const dateParam = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
        ? req.query.date
        : getTodayIsoDate();
      const leagueParam = typeof req.query.league === 'string' ? req.query.league.slice(0, 60).trim() : 'All';
      const refresh = req.query.refresh === 'true';

      const data = await getOrLoadFixtures(dateParam, leagueParam, refresh);
      res.json(data);
    } catch (err) {
      console.error('[/api/fixtures] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Generate Favourite 20 / Alternative Odds accumulator
  const ticketSchema = z.object({
    tier: z.enum(['favourite-20', 'alt-20', 'odds-10', 'odds-30', 'odds-50', 'high-risk']),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    excludeFixtureIds: z.array(z.string().max(120)).max(20).optional(),
    refresh: z.boolean().optional(),
  });

  app.post('/api/predictions/ticket', rateLimit(40, 60_000), async (req, res) => {
    try {
      const parsed = ticketSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid ticket generation request.' });
      }
      const date = parsed.data.date || getTodayIsoDate();
      const fixturesData = await getOrLoadFixtures(date, 'All', Boolean(parsed.data.refresh));

      const ticket = await generateAccumulatorTicket(
        fixturesData.fixtures,
        parsed.data.tier as TicketTier,
        date,
        parsed.data.excludeFixtureIds || []
      );
      res.json(ticket);
    } catch (err) {
      console.error('[/api/predictions/ticket] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Predict My Games (direct live standings lookup + Dixon-Coles Poisson)
  const myGamesSchema = z.object({
    fixtures: z
      .array(
        z.object({
          raw: z.string().trim().min(3).max(160),
          userOdds: z.number().min(1.01).max(1000).nullable().optional(),
        })
      )
      .min(1)
      .max(12),
  });

  app.post('/api/predictions/my-games', rateLimit(30, 60_000), async (req, res) => {
    try {
      const parsed = myGamesSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Please enter between 1 and 12 valid football fixtures (e.g. "Arsenal vs Liverpool").',
        });
      }
      const result = await resolveUserFixturesLive(
        parsed.data.fixtures.map((f) => ({ raw: f.raw, userOdds: f.userOdds ?? null })),
        getTodayIsoDate()
      );
      res.json(result);
    } catch (err) {
      console.error('[/api/predictions/my-games] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Weekly Football Pools (ALWAYS accessible official UK & Scottish league coupon)
  app.get('/api/pools', rateLimit(40, 60_000), async (req, res) => {
    try {
      const refresh = req.query.refresh === 'true';
      const date = getTodayIsoDate();
      const cacheKey = `pools:${date}`;
      if (!refresh) {
        const cached = getCached<WeeklyPoolsResponse>(cacheKey);
        if (cached && cached.fixtures.length > 0) return res.json(cached);
      }
      const data = await fetchLiveWeeklyPools(date);
      setCached(cacheKey, data, 10 * 60_000);
      res.json(data);
    } catch (err) {
      console.error('[/api/pools] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Football News Intelligence (direct live ESPN FC feeds)
  app.get('/api/news', rateLimit(40, 60_000), async (req, res) => {
    try {
      const league = typeof req.query.league === 'string' ? req.query.league.slice(0, 60).trim() : 'Latest';
      const refresh = req.query.refresh === 'true';
      const date = getTodayIsoDate();
      const cacheKey = `news:${date}:${league.toLowerCase()}`;
      if (!refresh) {
        const cached = getCached<NewsResponse>(cacheKey);
        if (cached && cached.items.length > 0) return res.json(cached);
      }
      const data = await fetchLiveNews(league);
      setCached(cacheKey, data, 10 * 60_000);
      res.json(data);
    } catch (err) {
      console.error('[/api/news] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Team Analysis (live standings, schedule splits, form, club news)
  app.get('/api/team', rateLimit(40, 60_000), async (req, res) => {
    try {
      const name = typeof req.query.name === 'string' ? req.query.name.trim().slice(0, 80) : '';
      if (name.length < 2) {
        return res.status(400).json({ error: 'Please enter a valid football club name.' });
      }
      const refresh = req.query.refresh === 'true';
      const cacheKey = `team:${name.toLowerCase()}`;
      if (!refresh) {
        const cached = getCached<TeamAnalysis>(cacheKey);
        if (cached) return res.json(cached);
      }
      let data = await fetchLiveTeamAnalysis(name);
      if (!data) {
        // Only fall back to grounded search for clubs outside our primary 12 leagues
        data = await fetchGroundedTeamAnalysis(name, getTodayIsoDate());
      }
      setCached(cacheKey, data, 15 * 60_000);
      res.json(data);
    } catch (err) {
      console.error('[/api/team] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Results & Performance ledger (read-only static version-controlled file)
  app.get('/api/performance', (_req, res) => {
    try {
      const ledgerPath = path.resolve(process.cwd(), 'data', 'prediction_ledger.json');
      const raw = fs.readFileSync(ledgerPath, 'utf-8');
      const parsed = JSON.parse(raw);
      const records: PerformanceRecord[] = Array.isArray(parsed.records) ? parsed.records : [];
      const correct = records.filter((r) => r.status === 'correct').length;
      const incorrect = records.filter((r) => r.status === 'incorrect').length;
      const pending = records.filter((r) => r.status === 'pending').length;
      const settled = correct + incorrect;

      const response: PerformanceResponse = {
        schemaVersion: String(parsed.schemaVersion || '1.0'),
        lastReviewed: String(parsed.lastReviewed || getTodayIsoDate()),
        transparencyNote: String(parsed.transparencyNote || ''),
        coverageStatus: String(parsed.coverageStatus || ''),
        records,
        summary: {
          total: records.length,
          correct,
          incorrect,
          pending,
          accuracyPct: settled > 0 ? Number(((correct / settled) * 100).toFixed(1)) : null,
        },
      };
      res.json(response);
    } catch (err) {
      console.error('[/api/performance] error:', err);
      res.status(500).json({ error: 'Could not read the version-controlled prediction ledger.' });
    }
  });

  // VIP enquiry & Naira payment instructions (NO database, NO accounts)
  const vipSchema = z.object({
    fullName: z.string().trim().min(2).max(100),
    whatsappNumber: z.string().trim().min(7).max(25),
    email: z.string().trim().email().max(120).optional().or(z.literal('')),
    packageTier: z.enum(['Silver VIP', 'Gold VIP', 'Premium VIP']),
    billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
    message: z.string().trim().max(600).optional().or(z.literal('')),
  });

  app.post('/api/vip/request', rateLimit(15, 60_000), async (req, res) => {
    const parsed = vipSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please enter a valid full name, WhatsApp number, billing cycle, and VIP package.',
      });
    }

    const { fullName, whatsappNumber, email, packageTier, billingCycle, message } = parsed.data;
    const amountNaira = getPlanPriceNaira(packageTier as VipTierName, billingCycle as BillingCycle);
    const amountFormatted = formatNaira(amountNaira);
    const cycleLabel = billingCycle === 'annual' ? 'Annual (12 months)' : 'Monthly (1 month)';
    const reference = `PND-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const { bankName, accountName, accountNumber } = getVipBankDetails();
    const paymentLink = sanitizeHttpUrl(process.env.VIP_PAYMENT_LINK);
    const hasBank = Boolean(bankName && accountName && accountNumber);

    const paymentLines = [
      hasBank ? `Bank Transfer: ${bankName} | ${accountName} | ${accountNumber}` : null,
      paymentLink ? `Online Payment Link: ${paymentLink}` : null,
    ].filter(Boolean);

    const summaryText = [
      `PUNDIT VIP Subscription Request`,
      `Ref: ${reference}`,
      `Package: ${packageTier} — ${cycleLabel}`,
      `Amount Due: ${amountFormatted}`,
      `Name: ${fullName}`,
      `WhatsApp: ${whatsappNumber}`,
      email ? `Email: ${email}` : null,
      message ? `Note: ${message}` : null,
      paymentLines.length ? '' : null,
      ...paymentLines,
    ]
      .filter((l) => l !== null)
      .join('\n');

    const paidConfirmationText = [
      `PUNDIT VIP Payment Confirmation`,
      `Ref: ${reference}`,
      `I have paid ${amountFormatted} for ${packageTier} (${cycleLabel}).`,
      `Name: ${fullName}`,
      `WhatsApp: ${whatsappNumber}`,
      `Please confirm my payment and send my ${packageTier} activation code.`,
    ].join('\n');

    const webhookUrl = getVipFormEndpoint();
    let webhookDelivered = false;
    let webhookError: string | null = null;

    if (webhookUrl) {
      try {
        const resp = await fetch(webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            _subject: `PUNDIT VIP Request: ${reference} — ${packageTier} (${amountFormatted})`,
            type: 'vip_interest',
            reference,
            fullName,
            whatsappNumber,
            email: email || 'not provided',
            packageTier,
            billingCycle: cycleLabel,
            amountNaira,
            amountFormatted,
            bankDetails: `${bankName} | ${accountName} | ${accountNumber}`,
            message: message || '',
            paidConfirmationText,
            summaryText,
            submittedAt: new Date().toISOString(),
          }),
        });
        webhookDelivered = resp.ok;
        if (!resp.ok) {
          webhookError = `Form endpoint returned status ${resp.status}.`;
        }
      } catch {
        webhookError = 'Failed to reach configured Formspree/webhook endpoint.';
      }
    }

    const adminWa = (process.env.ADMIN_WHATSAPP_NUMBER || '').replace(/[^\d]/g, '');
    const whatsappUrl =
      adminWa.length >= 8
        ? `https://wa.me/${adminWa}?text=${encodeURIComponent(summaryText)}`
        : null;
    const paidWhatsappUrl =
      adminWa.length >= 8
        ? `https://wa.me/${adminWa}?text=${encodeURIComponent(paidConfirmationText)}`
        : null;

    const status = webhookDelivered
      ? 'delivered'
      : whatsappUrl || hasBank || paymentLink
      ? 'ready_for_whatsapp'
      : 'unconfigured';

    res.json({
      status,
      delivered: webhookDelivered,
      reference,
      amountNaira,
      amountFormatted,
      packageTier,
      billingCycle,
      whatsappUrl,
      paidWhatsappUrl,
      paymentDetails: {
        bankName: hasBank ? bankName : null,
        accountName: hasBank ? accountName : null,
        accountNumber: hasBank ? accountNumber : null,
        paymentLink: paymentLink || null,
      },
      summaryText,
      paidConfirmationText,
      message: webhookDelivered
        ? `Request ${reference} logged. Transfer ${amountFormatted} to ${bankName} (${accountName} — ${accountNumber}), then upload your payment receipt below.`
        : webhookError ||
          `Transfer ${amountFormatted} to ${bankName} (${accountName} — ${accountNumber}) using reference ${reference}, copy your payment confirmation, and upload your receipt below for the 2-hour verification review.`,
    });
  });

  // --- VIP Receipt Upload & 2-Hour Pending Verification Store ---
  interface StoredVipSubmissionRecord {
    reference: string;
    status: VipReviewStatus;
    fullName: string;
    whatsappNumber: string;
    email: string;
    packageTier: VipTierName;
    billingCycle: BillingCycle;
    amountNaira: number;
    amountFormatted: string;
    paidConfirmationText: string;
    receiptFileName: string;
    receiptMimeType: string;
    receiptSizeBytes: number;
    storedReceiptFile: string;
    submittedAt: string;
    eligibleForReleaseAt: string;
    emailDispatchMode: 'resend' | 'webhook' | 'manual_admin';
  }

  const VIP_DATA_DIR = path.resolve(process.cwd(), 'data');
  const VIP_RECEIPTS_DIR = path.join(VIP_DATA_DIR, 'vip_receipts');
  const VIP_SUBMISSIONS_FILE = path.join(VIP_DATA_DIR, 'vip_submissions.json');
  const MAX_RECEIPT_BYTES = 4 * 1024 * 1024; // 4 MB

  function loadVipSubmissions(): StoredVipSubmissionRecord[] {
    try {
      if (!fs.existsSync(VIP_SUBMISSIONS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(VIP_SUBMISSIONS_FILE, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveVipSubmissions(list: StoredVipSubmissionRecord[]): void {
    fs.mkdirSync(VIP_DATA_DIR, { recursive: true });
    fs.writeFileSync(VIP_SUBMISSIONS_FILE, JSON.stringify(list, null, 2), 'utf-8');
  }

  function maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return '***';
    const prefix = local.slice(0, Math.min(2, local.length));
    return `${prefix}${'*'.repeat(Math.max(2, local.length - prefix.length))}@${domain}`;
  }

  function sanitizeReceiptName(raw: string): string {
    const base = path.basename(raw || 'receipt').replace(/[^a-zA-Z0-9._-]/g, '_');
    return base.slice(0, 80) || 'receipt';
  }

  function detectReceiptExtension(
    buffer: Buffer,
    declaredMime: string
  ): { ext: string; mime: string } | null {
    if (buffer.length < 12) return null;
    // JPEG magic bytes: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { ext: '.jpg', mime: 'image/jpeg' };
    }
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return { ext: '.png', mime: 'image/png' };
    }
    // WEBP magic bytes: RIFF....WEBP
    if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { ext: '.webp', mime: 'image/webp' };
    }
    // PDF magic bytes: %PDF-
    if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { ext: '.pdf', mime: 'application/pdf' };
    }
    void declaredMime;
    return null;
  }

  function toPublicPendingView(rec: StoredVipSubmissionRecord): VipPendingSubmission {
    const eligibleMs = new Date(rec.eligibleForReleaseAt).getTime();
    const remainingMs = Math.max(0, eligibleMs - Date.now());
    const computedStatus: VipReviewStatus =
      rec.status === 'code_sent'
        ? 'code_sent'
        : remainingMs > 0
        ? 'pending_review'
        : 'ready_for_code_dispatch';

    const masked = maskEmail(rec.email);
    const message =
      computedStatus === 'pending_review'
        ? `Payment receipt received for ${rec.packageTier} (${rec.amountFormatted}). Verification is now pending for at least ${VIP_REVIEW_HOLD_HOURS} hours before your unlocking code is sent to ${masked}.`
        : computedStatus === 'ready_for_code_dispatch'
        ? `The ${VIP_REVIEW_HOLD_HOURS}-hour pending review window has elapsed. Your unlocking code for ${rec.packageTier} is cleared for administrator email dispatch to ${masked}. Check your inbox and spam folder.`
        : `Your ${rec.packageTier} unlocking code has been emailed to ${masked}. Enter it below to open your workspace.`;

    return {
      reference: rec.reference,
      status: computedStatus,
      packageTier: rec.packageTier,
      billingCycle: rec.billingCycle,
      amountNaira: rec.amountNaira,
      amountFormatted: rec.amountFormatted,
      emailMasked: masked,
      receiptFileName: rec.receiptFileName,
      receiptReceived: true,
      submittedAt: rec.submittedAt,
      eligibleForReleaseAt: rec.eligibleForReleaseAt,
      remainingMs,
      holdHours: VIP_REVIEW_HOLD_HOURS,
      emailDispatchMode: rec.emailDispatchMode,
      message,
    };
  }

  async function sendResendEmail(to: string, subject: string, text: string): Promise<boolean> {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const from = (process.env.VIP_FROM_EMAIL || '').trim();
    if (!apiKey || !from) return false;
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  const receiptSchema = z.object({
    reference: z.string().trim().regex(/^PND-[A-F0-9]{6}$/),
    fullName: z.string().trim().min(2).max(100),
    whatsappNumber: z.string().trim().min(7).max(25),
    email: z.string().trim().email().max(120),
    packageTier: z.enum(['Silver VIP', 'Gold VIP', 'Premium VIP']),
    billingCycle: z.enum(['monthly', 'annual']),
    paidConfirmationText: z.string().trim().min(10).max(1200),
    receiptFileName: z.string().trim().min(1).max(160),
    receiptMimeType: z.string().trim().min(3).max(80),
    receiptBase64: z.string().min(16).max(6_200_000),
  });

  app.post(
    '/api/vip/receipt',
    express.json({ limit: '6mb' }),
    rateLimit(10, 60_000),
    async (req, res) => {
      const parsed = receiptSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            'Please provide a valid reference, email address, and payment receipt file (JPG, PNG, WEBP, or PDF up to 4 MB).',
        });
      }

      const data = parsed.data;
      const cleanedBase64 = data.receiptBase64.includes(',')
        ? data.receiptBase64.split(',').pop() || ''
        : data.receiptBase64;
      const fileBuffer = Buffer.from(cleanedBase64, 'base64');

      if (fileBuffer.length === 0 || fileBuffer.length > MAX_RECEIPT_BYTES) {
        return res.status(400).json({
          error: 'Receipt file must be between 1 KB and 4 MB.',
        });
      }

      const detected = detectReceiptExtension(fileBuffer, data.receiptMimeType);
      if (!detected) {
        return res.status(400).json({
          error: 'Unsupported receipt format. Please upload a valid JPG, PNG, WEBP image, or PDF document.',
        });
      }

      const amountNaira = getPlanPriceNaira(
        data.packageTier as VipTierName,
        data.billingCycle as BillingCycle
      );
      const amountFormatted = formatNaira(amountNaira);
      const safeOriginalName = sanitizeReceiptName(data.receiptFileName);
      const storedFileName = `${data.reference}-${crypto.randomBytes(6).toString('hex')}${detected.ext}`;

      try {
        fs.mkdirSync(VIP_RECEIPTS_DIR, { recursive: true });
        fs.writeFileSync(path.join(VIP_RECEIPTS_DIR, storedFileName), fileBuffer);
      } catch (err) {
        console.error('[/api/vip/receipt] file save error:', err);
        return res.status(500).json({
          error: 'Could not save the uploaded receipt on the server. Please retry.',
        });
      }

      const submittedAtMs = Date.now();
      const eligibleAtMs = submittedAtMs + VIP_REVIEW_HOLD_MS;
      const submittedAt = new Date(submittedAtMs).toISOString();
      const eligibleForReleaseAt = new Date(eligibleAtMs).toISOString();

      let emailDispatchMode: 'resend' | 'webhook' | 'manual_admin' = 'manual_admin';

      // Optional Resend email notifications (never auto-sends unlock code before 2-hour hold)
      if (hasResendEmailConfig()) {
        const userEmailOk = await sendResendEmail(
          data.email,
          `PUNDIT VIP Receipt Received — ${data.reference} (Pending 2-Hour Review)`,
          [
            `Hello ${data.fullName},`,
            ``,
            `We have received your payment receipt (${safeOriginalName}) for ${data.packageTier} (${data.billingCycle === 'annual' ? 'Annual' : 'Monthly'} — ${amountFormatted}).`,
            `Reference: ${data.reference}`,
            ``,
            `Status: PENDING VERIFICATION (minimum ${VIP_REVIEW_HOLD_HOURS} hours).`,
            `Earliest Unlock Code Release: ${eligibleForReleaseAt}`,
            ``,
            `Once verification completes after the 2-hour review hold, your ${data.packageTier} unlocking code will be sent to this email address.`,
            ``,
            `— PUNDIT Football Intelligence`,
            `18+ · Bet Responsibly`,
          ].join('\n')
        );
        const adminEmail = (process.env.ADMIN_NOTIFICATION_EMAIL || '').trim();
        if (adminEmail) {
          await sendResendEmail(
            adminEmail,
            `[NEW VIP RECEIPT] ${data.reference} — ${data.packageTier} (${amountFormatted})`,
            [
              data.paidConfirmationText,
              ``,
              `Subscriber Email: ${data.email}`,
              `Receipt File: ${safeOriginalName} (${detected.mime}, ${Math.round(fileBuffer.length / 1024)} KB)`,
              `Submitted At: ${submittedAt}`,
              `Hold Ends At (2 hrs): ${eligibleForReleaseAt}`,
              ``,
              `Please verify the OPAY transfer before emailing the ${data.packageTier} unlocking code after the 2-hour hold.`,
            ].join('\n')
          );
        }
        if (userEmailOk) emailDispatchMode = 'resend';
      }

      const webhookUrl = getVipFormEndpoint();
      if (emailDispatchMode === 'manual_admin' && webhookUrl) {
        const isFormspree = webhookUrl.includes('formspree.io');
        let forwarded = false;

        // Try multipart upload with receipt attachment first (works on Formspree plans with uploads)
        if (isFormspree && typeof FormData !== 'undefined' && typeof Blob !== 'undefined') {
          try {
            const fd = new FormData();
            fd.append('_subject', `[NEW VIP RECEIPT] ${data.reference} — ${data.packageTier} (${amountFormatted})`);
            fd.append('type', 'vip_receipt_uploaded');
            fd.append('reference', data.reference);
            fd.append('fullName', data.fullName);
            fd.append('whatsappNumber', data.whatsappNumber);
            fd.append('email', data.email);
            fd.append('packageTier', data.packageTier);
            fd.append('billingCycle', data.billingCycle);
            fd.append('amountFormatted', amountFormatted);
            fd.append('status', `PENDING VERIFICATION (minimum ${VIP_REVIEW_HOLD_HOURS} hours)`);
            fd.append('submittedAt', submittedAt);
            fd.append('eligibleForReleaseAt', eligibleForReleaseAt);
            fd.append('receiptFileName', safeOriginalName);
            fd.append('receiptSizeKB', String(Math.max(1, Math.round(fileBuffer.length / 1024))));
            fd.append('paidConfirmationText', data.paidConfirmationText);
            const blob = new Blob([new Uint8Array(fileBuffer)], { type: detected.mime });
            fd.append('receipt', blob, safeOriginalName);

            const fResp = await fetch(webhookUrl, {
              method: 'POST',
              headers: { Accept: 'application/json' },
              body: fd,
            });
            forwarded = fResp.ok;
          } catch {
            forwarded = false;
          }
        }

        // JSON fallback (or non-Formspree webhooks) so the admin always gets the payment confirmation alert
        if (!forwarded) {
          try {
            const wResp = await fetch(webhookUrl, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify({
                _subject: `[NEW VIP RECEIPT] ${data.reference} — ${data.packageTier} (${amountFormatted})`,
                type: 'vip_receipt_uploaded',
                reference: data.reference,
                fullName: data.fullName,
                whatsappNumber: data.whatsappNumber,
                email: data.email,
                packageTier: data.packageTier,
                billingCycle: data.billingCycle,
                amountNaira,
                amountFormatted,
                receiptFileName: safeOriginalName,
                receiptMimeType: detected.mime,
                receiptSizeBytes: fileBuffer.length,
                status: `PENDING VERIFICATION (minimum ${VIP_REVIEW_HOLD_HOURS} hours)`,
                submittedAt,
                eligibleForReleaseAt,
                paidConfirmationText: data.paidConfirmationText,
              }),
            });
            forwarded = wResp.ok;
          } catch {
            forwarded = false;
          }
        }

        if (forwarded) emailDispatchMode = 'webhook';
      }

      const record: StoredVipSubmissionRecord = {
        reference: data.reference,
        status: 'pending_review',
        fullName: data.fullName,
        whatsappNumber: data.whatsappNumber,
        email: data.email,
        packageTier: data.packageTier as VipTierName,
        billingCycle: data.billingCycle as BillingCycle,
        amountNaira,
        amountFormatted,
        paidConfirmationText: data.paidConfirmationText,
        receiptFileName: safeOriginalName,
        receiptMimeType: detected.mime,
        receiptSizeBytes: fileBuffer.length,
        storedReceiptFile: storedFileName,
        submittedAt,
        eligibleForReleaseAt,
        emailDispatchMode,
      };

      const existing = loadVipSubmissions().filter((r) => r.reference !== data.reference);
      existing.unshift(record);
      saveVipSubmissions(existing.slice(0, 500));

      return res.status(201).json(toPublicPendingView(record));
    }
  );

  app.get('/api/vip/status/:reference', rateLimit(40, 60_000), (req, res) => {
    const ref = String(req.params.reference || '').trim().toUpperCase();
    if (!/^PND-[A-F0-9]{6}$/.test(ref)) {
      return res.status(400).json({ error: 'Invalid reference format. Expected e.g. PND-E03FC2.' });
    }
    const found = loadVipSubmissions().find((r) => r.reference === ref);
    if (!found) {
      return res.status(404).json({
        error: `No uploaded receipt found for reference ${ref}. Upload your payment receipt first.`,
      });
    }
    return res.json(toPublicPendingView(found));
  });

  // Unlock paid VIP subscription via server-verified Paystack reference or admin-issued activation code
  const unlockSchema = z.object({
    codeOrReference: z.string().trim().min(4).max(120),
    billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
  });

  function safeEquals(a: string, b: string): boolean {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  function mapTierCode(prefix: string): VipTierName | null {
    const p = prefix.trim().toUpperCase();
    if (p === 'SILVER' || p === 'SILVER VIP' || p === 'SLV') return 'Silver VIP';
    if (p === 'GOLD' || p === 'GOLD VIP' || p === 'GLD') return 'Gold VIP';
    if (p === 'PREMIUM' || p === 'PREMIUM VIP' || p === 'PRM') return 'Premium VIP';
    return null;
  }

  app.post('/api/vip/unlock', rateLimit(12, 60_000), async (req, res) => {
    const parsed = unlockSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid activation code or payment reference.' });
    }

    const input = parsed.data.codeOrReference.trim();
    const billingCycle: BillingCycle = parsed.data.billingCycle;

    // 1. Check server-configured admin-issued activation codes (TIER:CODE)
    const rawCodes = (process.env.VIP_ACCESS_CODES || '').trim();
    if (rawCodes) {
      const entries = rawCodes.split(',').map((s) => s.trim()).filter(Boolean);
      for (const entry of entries) {
        const sep = entry.indexOf(':');
        if (sep === -1) continue;
        const tier = mapTierCode(entry.slice(0, sep));
        const expectedCode = entry.slice(sep + 1).trim();
        if (tier && expectedCode && safeEquals(input.toUpperCase(), expectedCode.toUpperCase())) {
          const session: VipUnlockedSession = {
            tier,
            billingCycle,
            reference: input.toUpperCase(),
            verifiedBy: 'access_code',
            unlockedAt: new Date().toISOString(),
            confirmationMessage: `Payment confirmed. Your ${tier} (${billingCycle === 'annual' ? 'Annual' : 'Monthly'}) subscription workspace is now open.`,
          };
          return res.json(session);
        }
      }
    }

    // 2. Check Paystack transaction verification if PAYSTACK_SECRET_KEY is configured
    const paystackKey = (process.env.PAYSTACK_SECRET_KEY || '').trim();
    if (paystackKey) {
      try {
        const verifyUrl = `https://api.paystack.co/transaction/verify/${encodeURIComponent(input)}`;
        const pRes = await fetch(verifyUrl, {
          headers: {
            Authorization: `Bearer ${paystackKey}`,
            Accept: 'application/json',
          },
        });
        const pJson: any = await pRes.json().catch(() => null);
        if (pRes.ok && pJson?.status && pJson?.data?.status === 'success') {
          const paidNaira = Number(pJson.data.amount || 0) / 100;
          if (paidNaira < 10000) {
            return res.status(400).json({
              error: `Transaction verified for ${formatNaira(paidNaira)}, which is below the minimum ₦10,000 Silver VIP subscription.`,
            });
          }

          let unlockedTier: VipTierName = 'Silver VIP';
          let detectedCycle: BillingCycle = billingCycle;
          if (paidNaira >= 500000) {
            unlockedTier = 'Premium VIP';
            detectedCycle = 'annual';
          } else if (paidNaira >= 250000) {
            unlockedTier = 'Gold VIP';
            detectedCycle = 'annual';
          } else if (paidNaira >= 100000) {
            unlockedTier = 'Silver VIP';
            detectedCycle = 'annual';
          } else if (paidNaira >= 50000) {
            unlockedTier = 'Premium VIP';
            detectedCycle = 'monthly';
          } else if (paidNaira >= 25000) {
            unlockedTier = 'Gold VIP';
            detectedCycle = 'monthly';
          }

          const session: VipUnlockedSession = {
            tier: unlockedTier,
            billingCycle: detectedCycle,
            reference: String(pJson.data.reference || input),
            verifiedBy: 'paystack',
            unlockedAt: new Date().toISOString(),
            confirmationMessage: `Payment of ${formatNaira(paidNaira)} verified via Paystack. Your ${unlockedTier} (${detectedCycle === 'annual' ? 'Annual' : 'Monthly'}) subscription is now open.`,
          };
          return res.json(session);
        }
      } catch (err) {
        console.error('[/api/vip/unlock] Paystack verification error:', err);
        return res.status(502).json({
          error: 'Could not reach Paystack to verify that payment reference. Please retry shortly.',
        });
      }
    }

    if (!rawCodes && !paystackKey) {
      return res.status(503).json({
        error: 'Payment verification is not yet enabled on the server. Add VIP_ACCESS_CODES or PAYSTACK_SECRET_KEY in Settings > Secrets to verify paid subscriptions.',
      });
    }

    return res.status(403).json({
      error: 'That activation code or payment reference could not be verified. Confirm your payment with the administrator and try again.',
    });
  });

  // ASK PUNDIT Assistant (powered by live ESPN match/news/pools context + gemini-helium)
  const askSchema = z.object({
    question: z.string().trim().min(2).max(500),
    history: z
      .array(
        z.object({
          id: z.string(),
          role: z.enum(['user', 'assistant']),
          text: z.string().max(1500),
          timestamp: z.string(),
        })
      )
      .max(10)
      .optional(),
  });

  app.post('/api/ask', rateLimit(20, 60_000), async (req, res) => {
    try {
      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please enter a valid football question (2–500 characters).' });
      }
      const today = getTodayIsoDate();
      const [fixturesData, newsData] = await Promise.all([
        getOrLoadFixtures(today, 'All', false).catch(() => null),
        fetchLiveNews('Latest').catch(() => null),
      ]);

      const contextLines: string[] = [];
      const sources: SourceCitation[] = [];

      if (fixturesData?.fixtures?.length) {
        contextLines.push(`TODAY'S FIXTURES (${fixturesData.fixtures.length} total, showing top 20):`);
        for (const f of fixturesData.fixtures.slice(0, 20)) {
          contextLines.push(
            `- ${f.homeTeam} vs ${f.awayTeam} (${f.competition}, ${f.date} ${f.kickoffTime}, status: ${f.status}${f.score ? ` ${f.score}` : ''}) | Pick: ${f.selectedMarket}${f.selectedOdds ? ` @ ${f.selectedOdds}` : ''} (${f.estimatedProbability ?? '-'}% est., ${f.confidence})${f.poisson ? ` | xG proxy: ${f.poisson.expectedHomeGoals}-${f.poisson.expectedAwayGoals}` : ''}`
          );
        }
        sources.push(...fixturesData.sources.slice(0, 3));
      }

      if (newsData?.items?.length) {
        contextLines.push(`\nLATEST FOOTBALL NEWS:`);
        for (const n of newsData.items.slice(0, 8)) {
          contextLines.push(`- [${n.verification} / ${n.category}] ${n.headline} (${n.source}, ${n.publishedAt})`);
        }
        sources.push(...newsData.sources.slice(0, 2));
      }

      const reply = await askPunditWithLiveContext(
        parsed.data.question,
        parsed.data.history || [],
        contextLines.join('\n') || 'Live feed temporarily empty.',
        sources,
        today
      );
      res.json(reply);
    } catch (err) {
      console.error('[/api/ask] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Multi-factor Deep AI Match Analysis (form, standings, H2H, referee, live Open-Meteo weather, Poisson & odds)
  const deepAnalysisSchema = z.object({
    fixture: z.object({
      id: z.string().min(2).max(160),
      homeTeam: z.string().min(1).max(120),
      awayTeam: z.string().min(1).max(120),
      competition: z.string().max(120),
      date: z.string().max(30),
      kickoffTime: z.string().max(40),
      status: z.enum(['upcoming', 'live', 'postponed', 'completed', 'unknown']),
    }).passthrough(),
  });

  app.post('/api/ai/deep-analysis', rateLimit(20, 60_000), async (req, res) => {
    try {
      const parsed = deepAnalysisSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid fixture payload for deep AI analysis.' });
      }
      const fixture = parsed.data.fixture as any;
      const cacheKey = `deep-ai:${fixture.id}`;
      const cached = getCached<any>(cacheKey);
      if (cached) return res.json(cached);

      const analysis = await runDeepAiMatchAnalysis(fixture);
      setCached(
        cacheKey,
        analysis,
        analysis.modelName.includes('gemini') ? 10 * 60_000 : 60_000
      );
      res.json(analysis);
    } catch (err) {
      console.error('[/api/ai/deep-analysis] error:', err);
      const mapped = getFriendlyApiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Mount Vite middleware in development, static dist in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PUNDIT server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start PUNDIT server:', err);
  process.exit(1);
});
