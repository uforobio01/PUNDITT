import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = '',
  label = 'Install App',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#10F07A]/40 bg-[#10F07A]/10 px-3.5 py-2 text-xs font-semibold text-[#10F07A] transition hover:bg-[#10F07A]/20 whitespace-nowrap shrink-0 min-h-[40px] ${className}`}
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#1E2A44] bg-[#0E1525] px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#10F07A]/50 whitespace-nowrap shrink-0 min-h-[40px] ${className}`}
        >
          <Share className="h-3.5 w-3.5 text-[#10F07A]" aria-hidden="true" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-2xl border border-[#1E2A44] bg-[#0E1525] p-6">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-lg font-bold text-white">Install PUNDIT on iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-[#141D32] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-slate-300 leading-relaxed">
                <li>1. Tap the <strong className="text-white">Share</strong> icon in Safari.</li>
                <li>2. Scroll down and select <strong className="text-white">Add to Home Screen</strong>.</li>
                <li>3. Tap <strong className="text-white">Add</strong> to launch PUNDIT full-screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#10F07A] py-2.5 text-sm font-bold text-[#04160C] hover:bg-[#00C864] transition"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
