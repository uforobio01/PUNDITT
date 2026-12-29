import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, MessageSquare, Send, X } from 'lucide-react';
import type { ChatMessage } from '../shared/types';
import { askPundit } from '../lib/api';

const QUICK_PROMPTS = [
  "What are today's strongest football predictions?",
  'Which matches today have strong Over 1.5 potential?',
  'Latest Premier League injury updates',
  'What is the current form of Real Madrid?',
];

export const AskPunditWidget: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask about today’s fixtures, team form, injuries, Over/Under goals, or paste up to five matches for grounded analysis. I separate verified facts from statistical estimates.',
      timestamp: new Date().toISOString(),
    },
  ]);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || loading) return;
    setError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: question,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const reply = await askPundit(question, nextHistory);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: reply.text,
          sources: reply.sources,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach ASK PUNDIT right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating launcher above mobile bottom bar */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close ASK PUNDIT assistant' : 'Open ASK PUNDIT assistant'}
        className="fixed bottom-20 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#10F07A] px-4 py-3 text-xs font-bold text-[#04160C] shadow-lg shadow-black/40 transition hover:bg-[#00C864] active:scale-[0.98] md:bottom-6 md:right-6 min-h-[44px]"
      >
        {open ? <X className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}
        <span className="whitespace-nowrap">{open ? 'Close' : 'ASK PUNDIT'}</span>
      </button>

      {open && (
        <section
          aria-label="ASK PUNDIT Football Intelligence Assistant"
          className="fixed inset-x-3 bottom-36 z-50 flex max-h-[70vh] flex-col overflow-hidden rounded-2xl border border-[#1E2A44] bg-[#0B111E] shadow-2xl shadow-black/70 sm:left-auto sm:right-6 sm:bottom-20 sm:w-[400px] sm:max-h-[560px]"
        >
          <div className="flex items-center justify-between border-b border-[#1E2A44] bg-[#0E1525] px-4 py-3">
            <div>
              <h3 className="text-sm font-bold text-white">ASK PUNDIT</h3>
              <p className="text-[11px] text-slate-400">Grounded football intelligence</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-[#141D32] hover:text-white min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#10F07A] font-medium text-[#04160C]'
                      : 'border border-[#1E2A44] bg-[#0E1525] text-slate-200'
                  }`}
                >
                  {m.text}
                </div>
                {m.sources && m.sources.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-2 px-1">
                    {m.sources.slice(0, 3).map((s, idx) => (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-[#10F07A] hover:underline"
                      >
                        {s.title}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && !loading && (
              <div className="pt-2 space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Suggested queries</div>
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => sendQuestion(qp)}
                    className="block w-full rounded-lg border border-[#1E2A44] bg-[#0E1525] px-3 py-2 text-left text-xs text-slate-300 transition hover:border-[#10F07A]/40 hover:text-white"
                  >
                    {qp}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="text-xs text-slate-400 px-1">
                Searching public football data and analysing…
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="flex items-center gap-2 border-t border-[#1E2A44] bg-[#0E1525] p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about a match, team, or injury..."
              maxLength={500}
              className="flex-1 rounded-lg border border-[#1E2A44] bg-[#070B14] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-[#10F07A] focus:outline-none min-h-[40px]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#10F07A] text-[#04160C] transition hover:bg-[#00C864] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
};
