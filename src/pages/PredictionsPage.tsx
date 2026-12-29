import React, { useMemo, useState } from 'react';
import { Calendar, RefreshCw, Search } from 'lucide-react';
import type { FixturesResponse } from '../shared/types';
import { FixtureCard } from '../components/FixtureCard';
import { ErrorState, LoadingSkeletonRows, SectionHeader, SourcesStrip } from '../components/ui';

interface PredictionsPageProps {
  selectedDate: string;
  onDateChange: (date: string) => void;
  data: FixturesResponse | null;
  loading: boolean;
  error: string | null;
  onFetch: (opts?: { date?: string; league?: string; refresh?: boolean }) => void;
  onInspectTeam: (team: string) => void;
}

const LEAGUE_FILTERS = [
  'All',
  'Premier League',
  'La Liga',
  'Serie A',
  'Bundesliga',
  'Ligue 1',
  'Champions League',
  'Championship',
];

export const PredictionsPage: React.FC<PredictionsPageProps> = ({
  selectedDate,
  onDateChange,
  data,
  loading,
  error,
  onFetch,
  onInspectTeam,
}) => {
  const [activeLeague, setActiveLeague] = useState('All');
  const [confidenceFilter, setConfidenceFilter] = useState<'All' | 'High' | 'Moderate' | 'Low'>('All');
  const [query, setQuery] = useState('');

  const filteredFixtures = useMemo(() => {
    const rows = data?.fixtures ?? [];
    return rows.filter((f) => {
      if (confidenceFilter !== 'All' && f.confidence !== confidenceFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${f.homeTeam} ${f.awayTeam} ${f.competition} ${f.selectedMarket}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, confidenceFilter, query]);

  const handleLeagueSelect = (league: string) => {
    setActiveLeague(league);
    onFetch({ date: selectedDate, league });
  };

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Today's Predictions"
        subtitle="Real fixtures analysed using Dixon-Coles adjusted Poisson modeling, expected goals, form, injuries, and grounded public data."
        action={
          <button
            type="button"
            onClick={() => onFetch({ date: selectedDate, league: activeLeague, refresh: true })}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-4 py-2.5 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[42px] whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Fixtures
          </button>
        }
      />

      {/* Filter Toolbar */}
      <div className="space-y-3 rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search team, league, or market..."
              className="w-full rounded-lg border border-[#1E2A44] bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[44px]"
            />
          </div>

          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                const next = e.target.value;
                if (next) {
                  onDateChange(next);
                  onFetch({ date: next, league: activeLeague });
                }
              }}
              aria-label="Select match date"
              className="w-full rounded-lg border border-[#1E2A44] bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white font-mono focus:border-[#10F07A] focus:outline-none min-h-[44px]"
            />
          </div>

          <select
            value={confidenceFilter}
            onChange={(e) => setConfidenceFilter(e.target.value as any)}
            aria-label="Filter by confidence level"
            className="rounded-lg border border-[#1E2A44] bg-[#070B14] px-3 py-2.5 text-sm text-white focus:border-[#10F07A] focus:outline-none min-h-[44px]"
          >
            <option value="All">All Confidence Levels</option>
            <option value="High">High Confidence</option>
            <option value="Moderate">Moderate Confidence</option>
            <option value="Low">Low Confidence</option>
          </select>
        </div>

        {/* Scrollable League Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          {LEAGUE_FILTERS.map((league) => {
            const active = activeLeague === league;
            return (
              <button
                key={league}
                type="button"
                onClick={() => handleLeagueSelect(league)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 min-h-[36px] ${
                  active
                    ? 'bg-[#10F07A] text-[#04160C]'
                    : 'bg-[#141D32] text-slate-300 hover:text-white'
                }`}
              >
                {league}
              </button>
            );
          })}
        </div>
      </div>

      {/* Coverage Banner */}
      {data?.coverageNote && !loading && (
        <p className="text-xs leading-relaxed text-slate-400">
          <span className="font-semibold text-slate-200">Coverage note:</span> {data.coverageNote}
        </p>
      )}

      {/* Content */}
      {loading ? (
        <LoadingSkeletonRows count={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => onFetch({ date: selectedDate, league: activeLeague, refresh: true })} />
      ) : filteredFixtures.length > 0 ? (
        <div className="space-y-3">
          {filteredFixtures.map((fixture) => (
            <FixtureCard
              key={fixture.id}
              fixture={fixture}
              onInspectTeam={onInspectTeam}
            />
          ))}
          {data && <SourcesStrip sources={data.sources} lastUpdated={data.lastUpdated} />}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-8 text-center">
          <h3 className="text-base font-bold text-white">No matching fixtures found</h3>
          <p className="mt-2 text-sm text-slate-400 max-w-md mx-auto">
            Try switching to &quot;All&quot; competitions, selecting another date, or clearing your search filter.
          </p>
        </div>
      )}

      <p className="border-t border-[#1E2A44] pt-4 text-xs text-slate-500">
        Analytical estimates represent model probabilities rather than certainties. Always treat predictions responsibly and verify current kickoff times and bookmaker prices before acting.
      </p>
    </div>
  );
};
