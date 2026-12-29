import React, { useMemo, useState } from 'react';
import { Check, ClipboardPaste, Copy, Share2, Trash2 } from 'lucide-react';
import type { FixturePrediction, SourceCitation } from '../shared/types';
import { analyzeMyGames, copyTextToClipboard, shareText } from '../lib/api';
import { FixtureCard } from '../components/FixtureCard';
import { ErrorState, LoadingSkeletonRows, SectionHeader, SourcesStrip } from '../components/ui';

const SAMPLE_FIXTURES = `Arsenal vs Liverpool
Chelsea vs Newcastle
Barcelona vs Valencia
Real Madrid vs Sevilla
Inter Milan vs Napoli`;

function parseInputLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\d+[\).\-\s]+/, '').trim())
    .filter((line) => line.length >= 3)
    .slice(0, 12);
}

interface MyGamesPageProps {
  onInspectTeam: (team: string) => void;
}

export const MyGamesPage: React.FC<MyGamesPageProps> = ({ onInspectTeam }) => {
  const [rawText, setRawText] = useState('');
  const [oddsByLine, setOddsByLine] = useState<Record<string, string>>({});
  const [results, setResults] = useState<FixturePrediction[]>([]);
  const [coverageNote, setCoverageNote] = useState<string | null>(null);
  const [sources, setSources] = useState<SourceCitation[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const parsedLines = useMemo(() => parseInputLines(rawText), [rawText]);

  const handlePaste = async () => {
    setPasteNotice(null);
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const txt = await navigator.clipboard.readText();
        if (txt.trim()) {
          setRawText(txt.trim());
          setPasteNotice('Fixtures pasted from clipboard.');
          return;
        }
      }
      setRawText(SAMPLE_FIXTURES);
      setPasteNotice('Clipboard empty or unavailable — loaded an editable sample format.');
    } catch {
      setRawText(SAMPLE_FIXTURES);
      setPasteNotice('Clipboard permission unavailable — loaded an editable sample format.');
    }
  };

  const handleAnalyse = async () => {
    if (parsedLines.length === 0) {
      setError('Paste at least one fixture (e.g. "Arsenal vs Liverpool") before running analysis.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const payload = parsedLines.map((raw) => {
        const num = Number(oddsByLine[raw]);
        return {
          raw,
          userOdds: Number.isFinite(num) && num > 1.01 ? num : null,
        };
      });
      const res = await analyzeMyGames(payload);
      setResults(res.fixtures);
      setCoverageNote(res.coverageNote);
      setSources(res.sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyse submitted fixtures.');
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setRawText('');
    setOddsByLine({});
    setResults([]);
    setCoverageNote(null);
    setSources([]);
    setError(null);
    setPasteNotice(null);
  };

  const buildSummaryText = () =>
    results
      .map(
        (r, i) =>
          `${i + 1}. ${r.homeTeam} vs ${r.awayTeam} (${r.competition}) — ${r.selectedMarket}${
            r.selectedOdds ? ` @ ${r.selectedOdds.toFixed(2)}` : ''
          }${r.estimatedProbability !== null ? ` (${r.estimatedProbability}% est.)` : ''} [${r.confidence}]`
      )
      .join('\n');

  const handleCopyAll = async () => {
    const ok = await copyTextToClipboard(
      `PUNDIT — Predict My Games Analysis\n\n${buildSummaryText()}\n\nProbabilistic estimates, not guaranteed results.`
    );
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <SectionHeader
        title="Predict My Games"
        subtitle="Paste football fixtures from bookmakers, websites, or WhatsApp messages. PUNDIT resolves teams against live public records, runs Poisson modeling, and highlights ambiguous or risky games."
      />

      {/* Input Card */}
      <div className="rounded-2xl border border-[#1E2A44] bg-[#0E1525] p-5 sm:p-6 space-y-4">
        <label htmlFor="my-games-input" className="block text-sm font-semibold text-white">
          Paste your fixtures (one per line, up to 12)
        </label>
        <textarea
          id="my-games-input"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={6}
          placeholder={`Arsenal vs Liverpool\nChelsea vs Newcastle\nBarcelona vs Valencia\nReal Madrid vs Sevilla\nInter Milan vs Napoli`}
          className="w-full rounded-xl border border-[#1E2A44] bg-[#070B14] p-4 font-mono text-sm leading-relaxed text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none"
        />

        {parsedLines.length > 0 && (
          <div className="space-y-2 border-t border-[#1E2A44] pt-4">
            <div className="text-xs font-medium text-slate-400">
              Optional: enter your bookmaker decimal odds per fixture
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {parsedLines.map((line) => (
                <div
                  key={line}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[#1E2A44] bg-[#0B111E] px-3 py-2"
                >
                  <span className="truncate text-xs text-slate-200">{line}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    max="1000"
                    placeholder="Odds"
                    value={oddsByLine[line] ?? ''}
                    onChange={(e) =>
                      setOddsByLine((prev) => ({ ...prev, [line]: e.target.value }))
                    }
                    className="w-20 rounded border border-[#1E2A44] bg-[#070B14] px-2 py-1 text-right font-mono text-xs text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {pasteNotice && <p className="text-xs text-[#10F07A]">{pasteNotice}</p>}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleAnalyse}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10F07A] px-6 py-3 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition disabled:opacity-60 min-h-[46px]"
          >
            {loading ? 'Analysing Fixtures…' : 'Analyse My Games'}
          </button>
          <button
            type="button"
            onClick={handlePaste}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#1E2A44] bg-[#141D32] px-4 py-3 text-sm font-semibold text-white hover:border-[#10F07A]/50 transition min-h-[46px]"
          >
            <ClipboardPaste className="h-4 w-4" />
            Paste Fixtures
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#1E2A44] bg-transparent px-4 py-3 text-sm font-semibold text-slate-300 hover:text-white hover:border-slate-500 transition min-h-[46px]"
          >
            <Trash2 className="h-4 w-4" />
            Clear
          </button>
        </div>
      </div>

      {/* Results */}
      {loading && <LoadingSkeletonRows count={Math.min(5, parsedLines.length || 3)} />}

      {error && !loading && <ErrorState message={error} onRetry={handleAnalyse} />}

      {!loading && results.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-white">
                Analysis Results ({results.length})
              </h3>
              {coverageNote && (
                <p className="mt-0.5 text-xs text-slate-400">{coverageNote}</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#0E1525] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#10F07A]/50 min-h-[40px]"
              >
                {copiedAll ? <Check className="h-3.5 w-3.5 text-[#10F07A]" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedAll ? 'Copied All' : 'Copy All'}
              </button>
              <button
                type="button"
                onClick={() => shareText('PUNDIT Fixture Analysis', buildSummaryText())}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2A44] bg-[#0E1525] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#10F07A]/50 min-h-[40px]"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {results.map((fixture) => (
              <FixtureCard
                key={fixture.id}
                fixture={fixture}
                onInspectTeam={onInspectTeam}
              />
            ))}
          </div>

          <SourcesStrip sources={sources} />
        </div>
      )}
    </div>
  );
};
