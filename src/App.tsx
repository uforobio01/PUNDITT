import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ClipboardList,
  Crown,
  Home,
  LayoutGrid,
  ListChecks,
  Menu,
  X,
} from 'lucide-react';
import type {
  AccumulatorTicket,
  FixturesResponse,
  NewsResponse,
  PageRoute,
  PublicConfig,
  WeeklyPoolsResponse,
} from './shared/types';
import {
  generateTicket,
  getFixtures,
  getFootballNews,
  getPublicConfig,
  getWeeklyPools,
} from './lib/api';
import { BrandLogo } from './components/BrandLogo';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AskPunditWidget } from './components/AskPunditWidget';
import { TermsModal } from './components/TermsModal';
import { getTermsAccepted, setTermsAccepted } from './lib/storage';
import { HomePage } from './pages/HomePage';
import { PredictionsPage } from './pages/PredictionsPage';
import { Favourite20Page } from './pages/Favourite20Page';
import { AlternativeOddsPage } from './pages/AlternativeOddsPage';
import { MyGamesPage } from './pages/MyGamesPage';
import { PoolsPage } from './pages/PoolsPage';
import { NewsPage } from './pages/NewsPage';
import { TeamAnalysisPage } from './pages/TeamAnalysisPage';
import { PerformancePage } from './pages/PerformancePage';
import { VipPage } from './pages/VipPage';

const ALL_ROUTES: Array<{ id: PageRoute; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'predictions', label: "Today's Predictions" },
  { id: 'favourite-20', label: 'Favourite 20' },
  { id: 'alternative-odds', label: 'Alternative Odds' },
  { id: 'my-games', label: 'Predict My Games' },
  { id: 'pools', label: 'Weekly Pools' },
  { id: 'news', label: 'Football News' },
  { id: 'teams', label: 'Team Analysis' },
  { id: 'performance', label: 'Results & Performance' },
  { id: 'vip', label: 'VIP Access' },
];

const MORE_MENU_ITEMS: Array<{ id: PageRoute; label: string }> = [
  { id: 'alternative-odds', label: 'Alternative Odds' },
  { id: 'news', label: 'Football News' },
  { id: 'teams', label: 'Team Analysis' },
  { id: 'performance', label: 'Results & Performance' },
];

function getInitialRoute(): PageRoute {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.replace('#', '') as PageRoute;
  return ALL_ROUTES.some((r) => r.id === hash) ? hash : 'home';
}

export default function App() {
  const [route, setRoute] = useState<PageRoute>(getInitialRoute);
  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [termsAccepted, setTermsAcceptedState] = useState<boolean>(() => getTermsAccepted());

  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [inspectTeam, setInspectTeam] = useState<string | null>(null);

  // Shared live state (cached server-side too)
  const [fixturesData, setFixturesData] = useState<FixturesResponse | null>(null);
  const [fixturesLoading, setFixturesLoading] = useState(false);
  const [fixturesError, setFixturesError] = useState<string | null>(null);

  const [featuredTicket, setFeaturedTicket] = useState<AccumulatorTicket | null>(null);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);

  const [poolsData, setPoolsData] = useState<WeeklyPoolsResponse | null>(null);
  const [poolsLoading, setPoolsLoading] = useState(false);
  const [poolsError, setPoolsError] = useState<string | null>(null);

  const [newsData, setNewsData] = useState<NewsResponse | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);

  const navigate = useCallback((next: PageRoute) => {
    setRoute(next);
    setMoreOpen(false);
    setMobileMenuOpen(false);
    window.location.hash = next === 'home' ? '' : next;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(getInitialRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const fetchFixtures = useCallback(
    async (opts: { date?: string; league?: string; refresh?: boolean } = {}) => {
      const targetDate = opts.date || selectedDate;
      setFixturesLoading(true);
      setFixturesError(null);
      try {
        const res = await getFixtures({
          date: targetDate,
          league: opts.league || 'All',
          refresh: opts.refresh,
        });
        setFixturesData(res);
      } catch (err) {
        setFixturesError(
          err instanceof Error ? err.message : 'Unable to retrieve daily football fixtures.'
        );
      } finally {
        setFixturesLoading(false);
      }
    },
    [selectedDate]
  );

  const fetchTicket = useCallback(
    async (opts: { alt?: boolean; refresh?: boolean; excludeIds?: string[] } = {}) => {
      setTicketLoading(true);
      setTicketError(null);
      try {
        const res = await generateTicket({
          tier: opts.alt ? 'alt-20' : 'favourite-20',
          date: selectedDate,
          refresh: opts.refresh,
          excludeFixtureIds: opts.excludeIds,
        });
        setFeaturedTicket(res);
      } catch (err) {
        setTicketError(
          err instanceof Error ? err.message : 'Unable to build Favourite 20 accumulator.'
        );
      } finally {
        setTicketLoading(false);
      }
    },
    [selectedDate]
  );

  const fetchPools = useCallback(async (refresh = false) => {
    setPoolsLoading(true);
    setPoolsError(null);
    try {
      const res = await getWeeklyPools(refresh);
      setPoolsData(res);
    } catch (err) {
      setPoolsError(err instanceof Error ? err.message : 'Unable to retrieve weekly pool fixtures.');
    } finally {
      setPoolsLoading(false);
    }
  }, []);

  const fetchNews = useCallback(async (league = 'Latest', refresh = false) => {
    setNewsLoading(true);
    setNewsError(null);
    try {
      const res = await getFootballNews(league, refresh);
      setNewsData(res);
    } catch (err) {
      setNewsError(err instanceof Error ? err.message : 'Unable to retrieve football news.');
    } finally {
      setNewsLoading(false);
    }
  }, []);

  // Load public config and initial live feeds (fixtures, pools coupon, news) on startup
  useEffect(() => {
    getPublicConfig()
      .then((cfg) => {
        setConfig(cfg);
        if (cfg.serverDate) setSelectedDate(cfg.serverDate);
        fetchFixtures({ date: cfg.serverDate });
      })
      .catch(() => {
        fetchFixtures();
      });
    fetchPools(false);
    fetchNews('Latest', false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Lazy-fetch pools/news when visiting those routes if not yet loaded
  useEffect(() => {
    if (route === 'pools' && !poolsData && !poolsLoading && !poolsError) {
      fetchPools(false);
    }
    if (route === 'news' && !newsData && !newsLoading && !newsError) {
      fetchNews('Latest', false);
    }
  }, [route, poolsData, poolsLoading, poolsError, newsData, newsLoading, newsError, fetchPools, fetchNews]);

  const handleInspectTeam = useCallback(
    (teamName: string) => {
      setInspectTeam(teamName);
      navigate('teams');
    },
    [navigate]
  );

  const isMoreActive = MORE_MENU_ITEMS.some((i) => i.id === route);

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
      {/* Sticky Top Header (Clean 3-zone contract on desktop, compact 52px on mobile) */}
      <header className="sticky top-0 z-30 border-b border-[#1E2A44] bg-[#070B14]/92 backdrop-blur-md">
        <div className="mx-auto flex h-13 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:h-16">
          {/* Zone 1: Single-line brand mark */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#10F07A] rounded-md"
            aria-label="PUNDIT Home"
          >
            <BrandLogo />
          </button>

          {/* Zone 2: 5 concise single-line nav links on desktop */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            <button
              type="button"
              onClick={() => navigate('predictions')}
              className={`whitespace-nowrap shrink-0 transition hover:text-white ${
                route === 'predictions'
                  ? 'text-[#10F07A] underline decoration-[#10F07A] underline-offset-8'
                  : ''
              }`}
            >
              Predictions
            </button>
            <button
              type="button"
              onClick={() => navigate('favourite-20')}
              className={`whitespace-nowrap shrink-0 transition hover:text-white ${
                route === 'favourite-20'
                  ? 'text-[#10F07A] underline decoration-[#10F07A] underline-offset-8'
                  : ''
              }`}
            >
              Favourite 20
            </button>
            <button
              type="button"
              onClick={() => navigate('my-games')}
              className={`whitespace-nowrap shrink-0 transition hover:text-white ${
                route === 'my-games'
                  ? 'text-[#10F07A] underline decoration-[#10F07A] underline-offset-8'
                  : ''
              }`}
            >
              My Games
            </button>
            <button
              type="button"
              onClick={() => navigate('pools')}
              className={`whitespace-nowrap shrink-0 transition hover:text-white ${
                route === 'pools'
                  ? 'text-[#10F07A] underline decoration-[#10F07A] underline-offset-8'
                  : ''
              }`}
            >
              Weekly Pools
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition hover:text-white ${
                  isMoreActive ? 'text-[#10F07A]' : ''
                }`}
              >
                More
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              {moreOpen && (
                <div
                  className="absolute left-0 top-10 z-40 w-56 rounded-xl border border-[#1E2A44] bg-[#0E1525] py-1.5 shadow-xl shadow-black/60"
                  onMouseLeave={() => setMoreOpen(false)}
                >
                  {MORE_MENU_ITEMS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`block w-full px-4 py-2.5 text-left text-sm transition hover:bg-[#141D32] ${
                        route === item.id ? 'text-[#10F07A] font-semibold' : 'text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                  <div className="my-1.5 border-t border-[#1E2A44]" />
                  <div className="px-3 py-1">
                    <PWAInstallButton className="w-full" />
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Single Primary Action (Desktop) / Menu Toggle (Mobile) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('vip')}
              className="hidden lg:inline-flex items-center rounded-lg bg-[#10F07A] px-4 py-2 text-xs font-bold text-[#04160C] transition hover:bg-[#00C864] whitespace-nowrap shrink-0 min-h-[38px]"
            >
              VIP Access
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Open menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#1E2A44] bg-[#0E1525] text-slate-200 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Full Slide-down Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm lg:hidden" onClick={() => setMobileMenuOpen(false)}>
          <aside
            className="absolute right-0 top-0 bottom-0 w-72 max-w-[85vw] border-l border-[#1E2A44] bg-[#0B111E] p-5 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1E2A44] pb-4">
              <BrandLogo compact />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-2 text-slate-400 hover:text-white min-w-[40px] min-h-[40px] flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-1">
              {ALL_ROUTES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3.5 py-3 text-left text-sm font-medium transition min-h-[44px] ${
                    route === item.id
                      ? 'bg-[#10F07A]/15 text-[#10F07A] font-semibold'
                      : 'text-slate-200 hover:bg-[#141D32]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="mt-6 border-t border-[#1E2A44] pt-4 space-y-4">
              <PWAInstallButton className="w-full" />
              <div className="flex items-center gap-2.5 text-xs text-slate-400">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-amber-400/60 font-mono text-[11px] font-bold text-amber-300">
                  18+
                </span>
                <span>Bet Responsibly. For informational purposes only.</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-24 sm:px-6 lg:pt-8 lg:pb-12">
        {route === 'home' && (
          <HomePage
            onNavigate={navigate}
            onInspectTeam={handleInspectTeam}
            fixturesData={fixturesData}
            fixturesLoading={fixturesLoading}
            fixturesError={fixturesError}
            onLoadFixtures={(refresh) => fetchFixtures({ refresh })}
            featuredTicket={featuredTicket}
            ticketLoading={ticketLoading}
            onGenerateFavourite20={() => fetchTicket({ alt: false })}
            newsData={newsData}
            newsLoading={newsLoading}
            onLoadNews={() => fetchNews('Latest', true)}
            poolsCount={poolsData?.summary.total ?? null}
            onLoadPools={() => fetchPools(true)}
          />
        )}

        {route === 'predictions' && (
          <PredictionsPage
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            data={fixturesData}
            loading={fixturesLoading}
            error={fixturesError}
            onFetch={fetchFixtures}
            onInspectTeam={handleInspectTeam}
          />
        )}

        {route === 'favourite-20' && (
          <Favourite20Page
            ticket={featuredTicket}
            loading={ticketLoading}
            error={ticketError}
            onGenerate={fetchTicket}
          />
        )}

        {route === 'alternative-odds' && <AlternativeOddsPage selectedDate={selectedDate} />}

        {route === 'my-games' && <MyGamesPage onInspectTeam={handleInspectTeam} />}

        {route === 'pools' && (
          <PoolsPage
            data={poolsData}
            loading={poolsLoading}
            error={poolsError}
            onFetch={fetchPools}
          />
        )}

        {route === 'news' && (
          <NewsPage
            data={newsData}
            loading={newsLoading}
            error={newsError}
            onFetch={fetchNews}
          />
        )}

        {route === 'teams' && <TeamAnalysisPage initialTeam={inspectTeam} />}

        {route === 'performance' && <PerformancePage />}

        {route === 'vip' && (
          <VipPage
            config={config}
            fixturesData={fixturesData}
            poolsData={poolsData}
            featuredTicket={featuredTicket}
            onNavigate={navigate}
            onGenerateFavourite20={() => fetchTicket({ alt: false })}
            termsAccepted={termsAccepted}
            onOpenTerms={() => setTermsOpen(true)}
            onAcceptTerms={() => {
              setTermsAccepted(true);
              setTermsAcceptedState(true);
            }}
          />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#1E2A44] bg-[#070B14] pb-24 lg:pb-8">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-lg space-y-2.5">
              <BrandLogo compact />
              <p className="text-xs font-semibold text-white">
                Turn Matchday Guesswork Into Sharp, Multi-Factor AI Reads.
              </p>
              <p className="text-xs leading-relaxed text-slate-400">
                Before calling any game, our AI engine weighs team form, league standings, head-to-head patterns, assigned referees, live venue weather, and real odds. Explore free predictions daily—or upgrade to{' '}
                <button
                  type="button"
                  onClick={() => navigate('vip')}
                  className="font-semibold text-[#10F07A] hover:underline"
                >
                  VIP Access
                </button>{' '}
                for priority shortlists, accumulators, and value-edge alerts.
              </p>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-400">
              <button type="button" onClick={() => navigate('predictions')} className="hover:text-white">Predictions</button>
              <button type="button" onClick={() => navigate('favourite-20')} className="hover:text-white">Favourite 20</button>
              <button type="button" onClick={() => navigate('my-games')} className="hover:text-white">Predict My Games</button>
              <button type="button" onClick={() => navigate('pools')} className="hover:text-white">Weekly Pools</button>
              <button type="button" onClick={() => navigate('performance')} className="hover:text-white">Performance</button>
              <button type="button" onClick={() => navigate('vip')} className="hover:text-white">VIP Access</button>
              <button
                type="button"
                onClick={() => setTermsOpen(true)}
                className="font-semibold text-amber-300 hover:underline"
              >
                Terms of Agreement
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-[#1E2A44] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/10 font-mono text-xs font-bold text-amber-300">
                18+
              </span>
              <p className="text-xs leading-relaxed text-slate-300">
                <strong className="text-white">Bet Responsibly · 18+ Only.</strong> Predictions are not 100% guaranteed—you may win or lose. Neither PUNDIT nor its owners are liable for any losses.{' '}
                <button
                  type="button"
                  onClick={() => setTermsOpen(true)}
                  className="text-[#10F07A] underline hover:text-white"
                >
                  Read Terms
                </button>
              </p>
            </div>
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              © {new Date().getFullYear()} PUNDIT
            </span>
          </div>
        </div>
      </footer>

      {/* Mobile Compact Bottom Navigation Bar (56px height) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#1E2A44] bg-[#070B14]/95 backdrop-blur-md lg:hidden pb-safe"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {(
            [
              { id: 'home', label: 'Home', Icon: Home },
              { id: 'predictions', label: 'Predictions', Icon: ListChecks },
              { id: 'my-games', label: 'My Games', Icon: ClipboardList },
              { id: 'pools', label: 'Pools', Icon: LayoutGrid },
              { id: 'vip', label: 'VIP', Icon: Crown },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = route === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition min-h-[44px] ${
                  active ? 'text-[#10F07A]' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.8} aria-hidden="true" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AskPunditWidget />
      <OfflineIndicator />
      <TermsModal
        open={termsOpen}
        accepted={termsAccepted}
        onAccept={() => {
          setTermsAccepted(true);
          setTermsAcceptedState(true);
        }}
        onClose={() => setTermsOpen(false)}
      />
    </div>
  );
}
