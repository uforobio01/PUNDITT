import React, { useMemo, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { NewsItem, NewsResponse } from '../shared/types';
import { ErrorState, LoadingSkeletonRows, SectionHeader, SourcesStrip } from '../components/ui';

const LEAGUE_TABS = [
  'Latest',
  'Premier League',
  'La Liga',
  'Serie A',
  'Bundesliga',
  'Ligue 1',
  'Champions League',
  'Other',
];

const CATEGORIES: Array<'All' | NewsItem['category']> = [
  'All',
  'Injuries',
  'Suspensions',
  'Transfers',
  'Managerial',
  'Team Form',
  'Tactics',
  'Squad Update',
  'League',
];

interface NewsPageProps {
  data: NewsResponse | null;
  loading: boolean;
  error: string | null;
  onFetch: (league: string, refresh?: boolean) => void;
}

export const NewsPage: React.FC<NewsPageProps> = ({ data, loading, error, onFetch }) => {
  const [league, setLeague] = useState('Latest');
  const [category, setCategory] = useState<'All' | NewsItem['category']>('All');

  const items = useMemo(() => {
    const list = data?.items ?? [];
    if (category === 'All') return list;
    return list.filter((i) => i.category === category);
  }, [data, category]);

  const selectLeague = (next: string) => {
    setLeague(next);
    onFetch(next);
  };

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Football News Intelligence"
        subtitle="Injuries, suspensions, transfers, managerial updates, and tactical developments sourced from publicly accessible publications. Confirmed reports are strictly separated from rumours."
        action={
          <button
            type="button"
            onClick={() => onFetch(league, true)}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-[#10F07A] px-4 py-2.5 text-xs font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[42px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh News
          </button>
        }
      />

      {/* League Filter Strip */}
      <div className="space-y-3 rounded-xl border border-[#1E2A44] bg-[#0E1525] p-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {LEAGUE_TABS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => selectLeague(l)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap shrink-0 min-h-[36px] ${
                league === l
                  ? 'bg-[#10F07A] text-[#04160C]'
                  : 'bg-[#141D32] text-slate-300 hover:text-white'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-t border-[#1E2A44] pt-3">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap shrink-0 ${
                category === c
                  ? 'text-[#10F07A] underline decoration-[#10F07A] underline-offset-4'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {data?.coverageNote && !loading && (
        <p className="text-xs text-slate-400">{data.coverageNote}</p>
      )}

      {loading ? (
        <LoadingSkeletonRows count={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => onFetch(league, true)} />
      ) : items.length > 0 ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {items.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5 transition hover:border-[#2C3D63]"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                    <span
                      className={`font-semibold ${
                        item.verification === 'Confirmed'
                          ? 'text-[#10F07A]'
                          : item.verification === 'Rumour'
                          ? 'text-amber-300'
                          : 'text-slate-200'
                      }`}
                    >
                      {item.verification}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-300">{item.team}</span>
                  </div>

                  <h3 className="mt-2 text-lg font-bold leading-snug text-white">
                    {item.headline}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.summary}</p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#1E2A44] pt-3 text-xs text-slate-400">
                  <span>
                    {item.source} · <span className="font-mono">{item.publishedAt}</span>
                  </span>
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#10F07A] hover:underline"
                    >
                      Read Source
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <span className="text-slate-500">No direct URL returned</span>
                  )}
                </div>
              </article>
            ))}
          </div>
          {data && <SourcesStrip sources={data.sources} lastUpdated={data.lastUpdated} />}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-8 text-center">
          <h3 className="text-base font-bold text-white">No news items match this filter</h3>
          <p className="mt-2 text-sm text-slate-400">
            Select &quot;All&quot; categories or refresh to scan the latest public reports.
          </p>
        </div>
      )}
    </div>
  );
};
