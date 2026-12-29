import React from 'react';
import { AlertTriangle, ExternalLink, RefreshCw } from 'lucide-react';
import type { SourceCitation } from '../shared/types';

export const TeamMonogram: React.FC<{
  code: string;
  logo?: string | null;
  alt?: string;
  tone?: 'home' | 'away';
}> = ({ code, logo, alt = '', tone = 'home' }) => {
  const [failed, setFailed] = React.useState(false);

  if (logo && !failed) {
    return (
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1E2A44] bg-[#0B111E] p-1">
        <img
          src={logo}
          alt={alt || `${code} crest`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border font-mono text-[11px] font-bold tracking-tight ${
        tone === 'home'
          ? 'border-[#10F07A]/30 bg-[#10F07A]/10 text-[#10F07A]'
          : 'border-[#1E2A44] bg-[#141D32] text-slate-200'
      }`}
    >
      {code.slice(0, 3).toUpperCase()}
    </span>
  );
};

export const LoadingSkeletonRows: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3" aria-busy="true" aria-label="Loading football intelligence data">
    {Array.from({ length: count }).map((_, i) => (
      <div
        key={i}
        className="rounded-xl border border-[#1E2A44] bg-[#0E1525] p-5 animate-pulse"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="h-3.5 w-36 rounded bg-[#1E2A44]" />
          <div className="h-3.5 w-20 rounded bg-[#1E2A44]" />
        </div>
        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="h-6 w-48 rounded bg-[#141D32]" />
          <div className="h-6 w-16 rounded bg-[#141D32]" />
        </div>
        <div className="mt-4 h-3 w-full max-w-md rounded bg-[#141D32]" />
      </div>
    ))}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Unable to load live data', message, onRetry }) => (
  <div className="rounded-xl border border-rose-500/30 bg-[#0E1525] p-6">
    <div className="flex items-start gap-3">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-semibold text-white">{title}</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{message}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#141D32] border border-[#1E2A44] px-4 py-2 text-xs font-semibold text-white transition hover:border-[#10F07A]/50 min-h-[40px]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Try Again
          </button>
        )}
      </div>
    </div>
  </div>
);

export const SourcesStrip: React.FC<{ sources: SourceCitation[]; lastUpdated?: string }> = ({
  sources,
  lastUpdated,
}) => {
  if (!sources.length && !lastUpdated) return null;
  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="border-t border-[#1E2A44] pt-4 text-xs text-slate-400">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {formattedTime && (
          <span className="font-mono tabular-nums text-slate-400">
            Updated {formattedTime}
          </span>
        )}
        {sources.length > 0 && formattedTime && <span aria-hidden="true">·</span>}
        {sources.length > 0 && <span>Sources:</span>}
        {sources.slice(0, 5).map((s, idx) => (
          <a
            key={`${s.url}-${idx}`}
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-slate-300 underline decoration-[#1E2A44] underline-offset-2 transition hover:text-[#10F07A] hover:decoration-[#10F07A]"
          >
            <span className="max-w-[180px] truncate">{s.title}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        ))}
      </div>
    </div>
  );
};

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">{title}</h2>
      {subtitle && (
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">{subtitle}</p>
      )}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const SafeHeroImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = React.useState(false);
  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-[#0E1525] via-[#0B1F1C] to-[#070B14] ${className}`}
        aria-label={alt}
      />
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
