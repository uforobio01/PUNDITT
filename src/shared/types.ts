export type PageRoute =
  | 'home'
  | 'predictions'
  | 'favourite-20'
  | 'alternative-odds'
  | 'my-games'
  | 'pools'
  | 'news'
  | 'teams'
  | 'performance'
  | 'vip';

export type MatchStatus = 'upcoming' | 'live' | 'postponed' | 'completed' | 'unknown';
export type ConfidenceLevel = 'High' | 'Moderate' | 'Low' | 'Insufficient Data';
export type VerificationStatus = 'Confirmed' | 'Report' | 'Rumour';
export type TicketTier = 'favourite-20' | 'alt-20' | 'odds-10' | 'odds-30' | 'odds-50' | 'high-risk';

export interface SourceCitation {
  title: string;
  url: string;
}

export interface MarketOption {
  market: string;
  selection: string;
  odds: number | null;
  oddsSource: string | null;
  estimatedProbability: number; // 0..1
  modelEdge: number | null; // estimatedProb - impliedProb
}

export interface PoissonSummary {
  expectedHomeGoals: number;
  expectedAwayGoals: number;
  homeWinProb: number;
  drawProb: number;
  awayWinProb: number;
  bttsYesProb: number;
  over15Prob: number;
  over25Prob: number;
  over35Prob: number;
  under25Prob: number;
  topScores: Array<{ score: string; probability: number }>;
  eloHomeExpected: number | null;
  modelNote: string;
}

export interface TeamMatchSnapshot {
  name: string;
  shortCode: string;
  formLast5?: string;
  goalsScoredPerGame?: number | null;
  goalsConcededPerGame?: number | null;
  xGFor?: number | null;
  xGAgainst?: number | null;
  leaguePosition?: number | null;
  eloEstimate?: number | null;
  injuries?: string[];
  suspensions?: string[];
  expectedFormation?: string | null;
}

export interface FixturePrediction {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeCode: string;
  awayCode: string;
  homeLogo?: string | null;
  awayLogo?: string | null;
  competition: string;
  country?: string;
  date: string;
  kickoffTime: string;
  status: MatchStatus;
  score?: string | null;
  venue?: string | null;
  dataReliability: 'Strong' | 'Moderate' | 'Limited' | 'Insufficient';
  selectedMarket: string;
  selectedOdds: number | null;
  oddsVerified: boolean;
  oddsProvider: string | null;
  estimatedProbability: number | null; // 0..100
  confidence: ConfidenceLevel;
  supportingStats: string[];
  reasons: string[];
  riskFactors: string[];
  availableMarkets: MarketOption[];
  poisson: PoissonSummary | null;
  homeSnapshot?: TeamMatchSnapshot;
  awaySnapshot?: TeamMatchSnapshot;
  headToHeadSummary?: string | null;
  dataSource: string;
  lastUpdated: string;
  citations: SourceCitation[];
  userEnteredOdds?: number | null;
  ambiguous?: boolean;
  ambiguityNote?: string | null;
}

export interface FixturesResponse {
  date: string;
  league: string;
  fixtures: FixturePrediction[];
  availableCompetitions: string[];
  sourceMode: 'live-api' | 'live-grounded' | 'external-api';
  lastUpdated: string;
  coverageNote: string;
  sources: SourceCitation[];
}

export interface TicketSelection {
  fixtureId: string;
  match: string;
  homeTeam: string;
  awayTeam: string;
  competition: string;
  kickoffTime: string;
  date: string;
  market: string;
  odds: number;
  oddsVerified: boolean;
  oddsSource: string;
  estimatedProbability: number; // 0..100
  confidence: ConfidenceLevel;
  reasoning: string;
  riskNote: string;
  citations: SourceCitation[];
}

export interface AccumulatorTicket {
  id: string;
  tier: TicketTier;
  title: string;
  targetOdds: number;
  combinedOdds: number;
  combinedProbability: number; // 0..100 assuming independence
  impliedProbability: number; // 0..100
  riskClassification: 'Moderate-High' | 'High' | 'Very High' | 'Extreme';
  selections: TicketSelection[];
  correlationWarning: string;
  honestyNotice: string | null;
  createdAt: string;
  sources: SourceCitation[];
  insufficient?: boolean;
  insufficientReason?: string;
}

export interface PoolFixture {
  fixtureNumber: number;
  homeTeam: string;
  awayTeam: string;
  competition: string;
  kickoff: string;
  prediction: '1' | 'X' | '2' | '1X' | 'X2' | '12';
  predictionLabel: string;
  category: 'Strong Home' | 'Potential Draw' | 'Away Selection' | 'Alternative';
  confidence: ConfidenceLevel;
  estimatedProb: number | null;
  h2hNote: string;
  statsNote: string;
  officialResult?: string | null;
  outcome?: '1' | 'X' | '2' | null;
  correct?: boolean | null;
}

export interface WeeklyPoolsResponse {
  provider: string;
  weekLabel: string;
  season: string;
  fixtures: PoolFixture[];
  summary: {
    total: number;
    strongHomes: number;
    potentialDraws: number;
    awaySelections: number;
    settledCount: number;
    correctCount: number;
    accuracyPct: number | null;
  };
  resultsAvailable: boolean;
  coverageNote: string;
  lastUpdated: string;
  sources: SourceCitation[];
}

export interface NewsItem {
  id: string;
  headline: string;
  summary: string;
  team: string;
  league: string;
  category:
    | 'Injuries'
    | 'Suspensions'
    | 'Transfers'
    | 'Managerial'
    | 'Team Form'
    | 'Tactics'
    | 'Squad Update'
    | 'League';
  source: string;
  publishedAt: string;
  url: string | null;
  verification: VerificationStatus;
}

export interface NewsResponse {
  league: string;
  items: NewsItem[];
  lastUpdated: string;
  coverageNote: string;
  sources: SourceCitation[];
}

export interface TeamMatchResult {
  date: string;
  opponent: string;
  venue: 'H' | 'A';
  score: string;
  result: 'W' | 'D' | 'L';
  competition: string;
}

export interface TeamAnalysis {
  name: string;
  shortCode: string;
  logo?: string | null;
  league: string;
  country: string;
  stadium?: string | null;
  manager?: string | null;
  leaguePosition: number | null;
  points: number | null;
  played: number | null;
  formString: string;
  last5: TeamMatchResult[];
  last10Summary: {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
  };
  homeRecord: string;
  awayRecord: string;
  stats: {
    goalsScoredPerGame: number | null;
    goalsConcededPerGame: number | null;
    xGForPerGame: number | null;
    xGAgainstPerGame: number | null;
    cleanSheetPct: number | null;
    bttsPct: number | null;
    over15Pct: number | null;
    over25Pct: number | null;
    under25Pct: number | null;
  };
  injuries: Array<{ player: string; detail: string; status: string }>;
  suspensions: Array<{ player: string; detail: string }>;
  expectedFormation: string | null;
  recentNews: Array<{ headline: string; source: string; date: string; url?: string | null }>;
  tacticalNote: string;
  lastUpdated: string;
  coverageNote: string;
  sources: SourceCitation[];
}

export interface PerformanceRecord {
  id: string;
  publishedAt: string;
  match: string;
  competition: string;
  market: string;
  odds: number | null;
  estimatedProbability: number | null;
  status: 'correct' | 'incorrect' | 'pending' | 'void';
  result?: string | null;
  ticketType?: string;
}

export interface PerformanceResponse {
  schemaVersion: string;
  lastReviewed: string;
  transparencyNote: string;
  coverageStatus: string;
  records: PerformanceRecord[];
  summary: {
    total: number;
    correct: number;
    incorrect: number;
    pending: number;
    accuracyPct: number | null;
  };
}

export type BillingCycle = 'monthly' | 'annual';
export type VipTierName = 'Silver VIP' | 'Gold VIP' | 'Premium VIP';

export type VipReviewStatus = 'pending_review' | 'ready_for_code_dispatch' | 'code_sent';

export interface VipPendingSubmission {
  reference: string;
  status: VipReviewStatus;
  packageTier: VipTierName;
  billingCycle: BillingCycle;
  amountNaira: number;
  amountFormatted: string;
  emailMasked: string;
  receiptFileName: string;
  receiptReceived: boolean;
  submittedAt: string;
  eligibleForReleaseAt: string;
  remainingMs: number;
  holdHours: number;
  emailDispatchMode: 'resend' | 'webhook' | 'manual_admin';
  message: string;
}

export interface VipUnlockedSession {
  tier: VipTierName;
  billingCycle: BillingCycle;
  reference: string;
  verifiedBy: 'paystack' | 'access_code';
  unlockedAt: string;
  confirmationMessage: string;
}

export interface PublicConfig {
  adminWhatsAppConfigured: boolean;
  adminWhatsAppNumber: string;
  emailWebhookConfigured: boolean;
  externalFootballApiConfigured: boolean;
  oddsApiConfigured: boolean;
  geminiConfigured: boolean;
  serverDate: string;
  vipPaymentConfigured: boolean;
  vipBankName: string;
  vipAccountName: string;
  vipAccountNumber: string;
  vipPaymentLink: string;
  vipPaystackVerificationEnabled: boolean;
  vipAccessCodesEnabled: boolean;
  vipEmailDeliveryConfigured: boolean;
  vipReviewHoldHours: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: SourceCitation[];
  timestamp: string;
}

export interface WeatherSnapshot {
  venueName: string | null;
  city: string | null;
  country: string | null;
  temperatureC: number | null;
  windSpeedKmh: number | null;
  precipitationMm: number | null;
  precipitationProbPct: number | null;
  condition: string;
  pitchImpactNote: string;
  source: string;
}

export interface AiFactorAssessment {
  factor:
    | 'Form & Momentum'
    | 'League Standing'
    | 'Head-to-Head Patterns'
    | 'Referee Profile'
    | 'Weather & Pitch'
    | 'Statistical Model';
  impact: 'Positive' | 'Neutral' | 'Caution' | 'Limited Data';
  summary: string;
}

export interface DeepAiMatchAnalysis {
  fixtureId: string;
  match: string;
  competition: string;
  modelName: string;
  analyzedAt: string;
  aiPrimaryPick: string;
  aiAlternativeAngle: string;
  aiAdjustedProbability: number; // 0..100
  aiConfidence: ConfidenceLevel;
  riskRating: 'Moderate' | 'Elevated' | 'High';
  tacticalSummary: string;
  refereeName: string | null;
  refereeNote: string;
  h2hSummary: string | null;
  h2hMatches: Array<{ date: string; summary: string; score: string }>;
  homeLast5: string[];
  awayLast5: string[];
  weather: WeatherSnapshot | null;
  factors: AiFactorAssessment[];
  riskWarning: string;
  sources: SourceCitation[];
}

