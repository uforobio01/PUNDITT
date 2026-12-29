import React from 'react';
import {
  ArrowRight,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import type {
  AccumulatorTicket,
  FixturesResponse,
  NewsResponse,
  PageRoute,
} from '../shared/types';
import { FixtureCard } from '../components/FixtureCard';
import { ErrorState, LoadingSkeletonRows, SafeHeroImage, SectionHeader, SourcesStrip } from '../components/ui';

const HERO_IMAGE = '/src/assets/images/hero_stadium_night_1798556685298.jpg';
const NEWS_IMAGE = '/src/assets/images/news_matchday_pitch_1798556685574.jpg';
const POOLS_IMAGE = '/src/assets/images/pools_scoreboard_tunnel_1798556685220.jpg';

interface HomePageProps {
  onNavigate: (route: PageRoute) => void;
  onInspectTeam: (team: string) => void;
  fixturesData: FixturesResponse | null;
  fixturesLoading: boolean;
  fixturesError: string | null;
  onLoadFixtures: (refresh?: boolean) => void;
  featuredTicket: AccumulatorTicket | null;
  ticketLoading: boolean;
  onGenerateFavourite20: () => void;
  newsData: NewsResponse | null;
  newsLoading: boolean;
  onLoadNews: () => void;
  poolsCount?: number | null;
  onLoadPools: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  onNavigate,
  onInspectTeam,
  fixturesData,
  fixturesLoading,
  fixturesError,
  onLoadFixtures,
  featuredTicket,
  ticketLoading,
  onGenerateFavourite20,
  newsData,
  newsLoading,
  onLoadNews,
  poolsCount,
  onLoadPools,
}) => {
  const fixtures = fixturesData?.fixtures ?? [];
  const analysedCount = fixtures.filter((f) => f.dataReliability !== 'Insufficient').length;
  const generatedPredictionsCount = fixtures.filter(
    (f) => f.selectedMarket && f.selectedMarket !== 'Insufficient Data'
  ).length;
  const majorFixtures = fixtures.slice(0, 4);

  const quickLinks: Array<{ route: PageRoute; title: string; detail: string; cta: string }> = [
    {
      route: 'favourite-20',
      title: 'Favourite 20 Odds',
      detail: 'Curated accumulator up to 5 legs targeting approximately 20.00 decimal odds.',
      cta: 'Open Favourite 20',
    },
    {
      route: 'alternative-odds',
      title: 'Alternative 20 Odds',
      detail: 'Compare 10, 20, 30, 50 and high-risk accumulator combinations transparently.',
      cta: 'Compare Combinations',
    },
    {
      route: 'my-games',
      title: 'Predict My Games',
      detail: 'Paste fixtures from bookmakers or WhatsApp and run instant grounded analysis.',
      cta: 'Paste Fixtures',
    },
    {
      route: 'pools',
      title: 'Weekly Pools',
      detail: 'Weekly pool fixtures, strong homes, potential draws, and official result tracking.',
      cta: 'View Weekly Pools',
    },
    {
      route: 'news',
      title: 'Football News',
      detail: 'Verified injury, suspension, transfer, and tactical reports with source links.',
      cta: 'Read Intelligence',
    },
    {
      route: 'vip',
      title: 'VIP Access',
      detail: 'Direct Silver, Gold, and Premium enquiry — no accounts or passwords required.',
      cta: 'Request VIP Access',
    },
  ];

  return (
    <div className="space-y-12 pb-10">
      {/* A. HERO SECTION */}
      <section className="relative overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0B111E]">
        <SafeHeroImage
          src={HERO_IMAGE}
          alt="Modern European football stadium pitch illuminated at night"
          className="absolute inset-0 h-full w-full object-cover opacity-50"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#070B14] via-[#070B14]/88 to-[#070B14]/55"
        />
        <div className="relative z-10 flex flex-col justify-between px-6 py-12 sm:px-10 sm:py-16 lg:min-h-[420px] lg:max-w-3xl">
          <div>
            <p className="font-mono text-xs font-semibold tracking-wider text-[#10F07A]">
              PUNDIT · AI Football Intelligence
            </p>
            <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.06]">
              Smarter Football Analysis. Better-Informed Predictions.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-200">
              Stop guessing on matchday. Our multi-factor AI engine analyzes <strong>recent form, league standings, head-to-head patterns, assigned referees, live venue weather, and real odds</strong> before calling a single pick—built to sharpen your edge while respecting matchday risk (18+ · not 100% guaranteed).
            </p>
            <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-medium text-slate-300">
              <span className="rounded-md border border-[#1E2A44] bg-[#070B14]/80 px-2.5 py-1">Form &amp; Momentum</span>
              <span className="rounded-md border border-[#1E2A44] bg-[#070B14]/80 px-2.5 py-1">League Standings</span>
              <span className="rounded-md border border-[#1E2A44] bg-[#070B14]/80 px-2.5 py-1">H2H History</span>
              <span className="rounded-md border border-[#1E2A44] bg-[#070B14]/80 px-2.5 py-1">Referee Profile</span>
              <span className="rounded-md border border-[#1E2A44] bg-[#070B14]/80 px-2.5 py-1">Live Pitch Weather</span>
              <span className="rounded-md border border-[#10F07A]/40 bg-[#10F07A]/10 px-2.5 py-1 text-[#10F07A]">Gemini AI Model</span>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => onNavigate('predictions')}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10F07A] px-6 py-3.5 text-sm font-bold text-[#04160C] transition hover:bg-[#00C864] min-h-[48px] whitespace-nowrap"
            >
              Explore Today&apos;s Predictions
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                onGenerateFavourite20();
                onNavigate('favourite-20');
              }}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 bg-[#070B14]/70 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:border-[#10F07A] hover:text-[#10F07A] min-h-[48px] whitespace-nowrap"
            >
              Generate 20 Odds
            </button>
            <button
              type="button"
              onClick={() => onNavigate('vip')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#10F07A]/45 bg-[#10F07A]/15 px-6 py-3.5 text-sm font-bold text-[#10F07A] backdrop-blur-sm transition hover:bg-[#10F07A]/25 min-h-[48px] whitespace-nowrap"
            >
              Join VIP · From ₦10k
            </button>
          </div>
        </div>
      </section>

      {/* B. DAILY FOOTBALL OVERVIEW */}
      <section aria-label="Daily football overview">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
            <div className="text-xs font-medium text-slate-400">Available Fixtures</div>
            <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
              {fixturesLoading ? '…' : fixturesData ? fixtures.length : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {fixturesData ? `${fixturesData.date}` : 'Tap load below'}
            </div>
          </div>
          <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
            <div className="text-xs font-medium text-slate-400">Analysed Matches</div>
            <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#10F07A]">
              {fixturesLoading ? '…' : fixturesData ? analysedCount : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">Sufficient public stats</div>
          </div>
          <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
            <div className="text-xs font-medium text-slate-400">Generated Picks</div>
            <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
              {fixturesLoading ? '…' : fixturesData ? generatedPredictionsCount : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">Poisson &amp; xG backed</div>
          </div>
          <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5">
            <div className="text-xs font-medium text-slate-400">News Updates</div>
            <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
              {newsLoading ? '…' : newsData ? newsData.items.length : '—'}
            </div>
            <div className="mt-1 text-xs text-slate-500">Verified &amp; attributed</div>
          </div>
        </div>
      </section>

      {/* C. FEATURED PREDICTION (FAVOURITE 20 HIGHLIGHT) */}
      <section className="rounded-2xl border border-[#1E2A44] bg-[#0E1525] p-6 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-semibold text-[#10F07A]">Featured Selection</p>
            <h2 className="mt-1.5 text-2xl font-bold text-white sm:text-3xl">
              PUNDIT Favourite 20
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              Our signature accumulator builder searches today&apos;s grounded fixtures and combines at most five distinct matches toward approximately 20.00 decimal odds—without fabricating prices or forcing weak legs.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onGenerateFavourite20();
                  onNavigate('favourite-20');
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-5 py-2.5 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[44px]"
              >
                {ticketLoading ? 'Analysing…' : featuredTicket && !featuredTicket.insufficient ? 'View Full Ticket' : 'Build Favourite 20'}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('alternative-odds')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-[#10F07A]/40 transition min-h-[44px]"
              >
                Explore Alternative Odds
              </button>
            </div>
          </div>

          <div className="w-full lg:max-w-md border-t border-[#1E2A44] pt-5 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
            {featuredTicket && !featuredTicket.insufficient ? (
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-xs text-slate-400">Combined Decimal Odds</span>
                  <span className="font-mono text-3xl font-bold tabular-nums text-[#10F07A]">
                    {featuredTicket.combinedOdds.toFixed(2)}
                  </span>
                </div>
                <div className="mt-3 divide-y divide-[#1E2A44]">
                  {featuredTicket.selections.map((s) => (
                    <div key={s.fixtureId} className="flex items-center justify-between gap-3 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-white">{s.match}</div>
                        <div className="text-slate-400">{s.market} · {s.estimatedProbability}% est.</div>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-slate-200">
                        {s.odds.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : featuredTicket?.insufficient ? (
              <div className="text-sm leading-relaxed text-slate-300">
                <div className="font-semibold text-amber-300">Honesty Guardrail Active</div>
                <p className="mt-1.5 text-xs text-slate-400">
                  {featuredTicket.insufficientReason}
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-xs text-slate-400">
                <div className="text-sm font-semibold text-white">Ready to Analyse Today&apos;s Slate</div>
                <p className="leading-relaxed">
                  Click <strong className="text-slate-200">Build Favourite 20</strong> to scan real public fixtures, calculate Poisson probabilities, and multiply verified decimal odds mathematically.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* D. QUICK ACCESS CARDS */}
      <section className="space-y-5">
        <SectionHeader
          title="Platform Modules"
          subtitle="Direct access to PUNDIT’s daily prediction, custom analysis, pools, and intelligence tools."
        />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((card) => (
            <button
              key={card.route}
              type="button"
              onClick={() => onNavigate(card.route)}
              className="group flex flex-col justify-between rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5 text-left transition hover:border-[#10F07A]/50 hover:bg-[#111A2E]"
            >
              <div>
                <h3 className="text-lg font-bold text-white group-hover:text-[#10F07A] transition">
                  {card.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{card.detail}</p>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#10F07A]">
                {card.cta}
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* E. TODAY'S MAJOR FIXTURES */}
      <section className="space-y-5">
        <SectionHeader
          title="Today's Analysed Fixtures"
          subtitle={
            fixturesData
              ? fixturesData.coverageNote
              : 'Real fixtures retrieved from publicly accessible football sources.'
          }
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLoadFixtures(true)}
                disabled={fixturesLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#0E1525] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#10F07A]/50 disabled:opacity-60 min-h-[40px]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${fixturesLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => onNavigate('predictions')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#141D32] px-3.5 py-2 text-xs font-semibold text-[#10F07A] transition hover:bg-[#1E2A44] min-h-[40px]"
              >
                All Predictions
              </button>
            </div>
          }
        />

        {fixturesLoading ? (
          <LoadingSkeletonRows count={3} />
        ) : fixturesError ? (
          <ErrorState message={fixturesError} onRetry={() => onLoadFixtures(true)} />
        ) : majorFixtures.length > 0 ? (
          <div className="space-y-3">
            {majorFixtures.map((fixture) => (
              <FixtureCard
                key={fixture.id}
                fixture={fixture}
                onInspectTeam={onInspectTeam}
              />
            ))}
            {fixturesData && (
              <SourcesStrip sources={fixturesData.sources} lastUpdated={fixturesData.lastUpdated} />
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-6 text-sm text-slate-300">
            No fixtures retrieved for today yet. Load live match data or paste your own fixtures inside{' '}
            <button
              type="button"
              onClick={() => onNavigate('my-games')}
              className="font-semibold text-[#10F07A] hover:underline"
            >
              Predict My Games
            </button>
            .
          </div>
        )}
      </section>

      {/* F. EDITORIAL SPLIT: NEWS & WEEKLY POOLS */}
      <section className="grid gap-6 lg:grid-cols-2 items-stretch">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0E1525]">
          <div className="relative h-48 overflow-hidden">
            <SafeHeroImage
              src={NEWS_IMAGE}
              alt="Football resting on wet emerald stadium grass under night floodlights"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E1525] via-[#0E1525]/40 to-transparent" />
          </div>
          <div className="flex flex-1 flex-col p-6">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl font-bold text-white">Latest Football News</h3>
              <button
                type="button"
                onClick={onLoadNews}
                className="text-xs font-semibold text-[#10F07A] hover:underline"
              >
                {newsLoading ? 'Loading…' : 'Refresh'}
              </button>
            </div>
            {newsData && newsData.items.length > 0 ? (
              <div className="mt-4 divide-y divide-[#1E2A44] flex-1">
                {newsData.items.slice(0, 3).map((item) => (
                  <div key={item.id} className="py-3 first:pt-0">
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className={item.verification === 'Confirmed' ? 'text-[#10F07A]' : 'text-amber-300'}>
                        {item.verification}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{item.source}</span>
                    </div>
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-start gap-1 text-sm font-semibold text-white hover:text-[#10F07A] transition"
                      >
                        <span>{item.headline}</span>
                        <ExternalLink className="mt-1 h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <p className="mt-1 text-sm font-semibold text-white">{item.headline}</p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-400 flex-1">
                {newsLoading
                  ? 'Retrieving verified injuries, suspensions, and transfer news…'
                  : 'Open the Football News Intelligence Centre to fetch verified reports and rumours.'}
              </p>
            )}
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#10F07A]"
            >
              Open News Centre
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-col overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0E1525]">
          <div className="relative h-48 overflow-hidden">
            <SafeHeroImage
              src={POOLS_IMAGE}
              alt="Dark concrete football stadium tunnel leading onto illuminated green pitch"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E1525] via-[#0E1525]/40 to-transparent" />
          </div>
          <div className="flex flex-1 flex-col justify-between p-6">
            <div>
              <p className="text-xs font-medium text-[#10F07A]">
                {poolsCount ? `${poolsCount} Live Coupon Fixtures Loaded` : 'Live Weekly Coupon Intelligence'}
              </p>
              <h3 className="mt-1 text-xl font-bold text-white">Weekly Football Pools</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
                Access the live UK &amp; Scottish weekly pool coupon immediately with Home/Draw/Away classifications, strong home selections, potential draws, and official result comparisons where completed.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  onLoadPools();
                  onNavigate('pools');
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-5 py-2.5 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition min-h-[42px]"
              >
                Load This Week&apos;s Official Pool Coupon
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('performance')}
                className="inline-flex items-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-[#10F07A]/40 transition min-h-[42px]"
              >
                Results &amp; Transparency
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
