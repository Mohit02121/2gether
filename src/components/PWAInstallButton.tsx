import React, { useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'primary';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'primary',
  label = 'Install App',
}) => {
  const { canPromptNatively, isInstalled, isIOS, isAndroid, isInAppBrowser, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptNatively) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'header'
      ? 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#131519] px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium text-[#F4F4F5] hover:border-[#E5A93B]/60 hover:text-[#E5A93B] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] sm:min-h-[40px]'
      : 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#E5A93B] px-5 py-3 text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] transition-colors cursor-pointer min-h-[44px]';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <Download className="h-4 w-4 shrink-0" />
        <span>{variant === 'header' ? 'Install' : label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-cowatch-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#131519] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="cowatch app icon"
                  className="h-11 w-11 rounded-xl object-cover shadow"
                />
                <div>
                  <h3
                    id="install-cowatch-title"
                    className="font-display text-base font-bold text-[#F4F4F5]"
                  >
                    Install cowatch
                  </h3>
                  <p className="text-xs text-[#9CA3AF]">
                    {isIOS
                      ? 'Add to your iPhone or iPad Home Screen'
                      : isAndroid
                        ? 'Install directly on your Android home screen'
                        : 'Works on Android, iOS, iPadOS & Desktop'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F4F4F5] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[#D1D5DB]">
              {isInAppBrowser && (
                <div className="rounded-xl border border-[#E5A93B]/50 bg-[#E5A93B]/10 p-3 text-xs text-[#FDE68A] leading-relaxed">
                  You&apos;re inside an in-app browser (like WhatsApp, Instagram, or Gmail). Tap the menu (⋮ or Share) and choose <strong className="text-white">Open in {isIOS ? 'Safari' : 'Chrome'}</strong> so Install, camera, and microphone work properly.
                </div>
              )}
              {isIOS ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0C0E] p-3.5 space-y-2.5">
                  <div className="text-xs font-semibold text-[#E5A93B]">iPhone &amp; iPad (Safari)</div>
                  <ol className="space-y-2 text-xs leading-relaxed">
                    <li className="flex items-start gap-2">
                      <Share className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4F4F5]" />
                      <span>
                        Tap the <strong className="text-[#F4F4F5]">Share</strong> button in Safari&apos;s toolbar.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <PlusSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4F4F5]" />
                      <span>
                        Scroll down and tap <strong className="text-[#F4F4F5]">Add to Home Screen</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4F4F5]" />
                      <span>
                        Tap <strong className="text-[#F4F4F5]">Add</strong> — cowatch launches fullscreen like a native app.
                      </span>
                    </li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-white/[0.08] bg-[#0B0C0E] p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-[#34D399]">Android (Chrome / Edge / Brave)</div>
                    <ol className="space-y-1.5 text-xs leading-relaxed">
                      <li className="flex items-start gap-2">
                        <MoreVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4F4F5]" />
                        <span>
                          Open this page in Chrome and tap the <strong className="text-[#F4F4F5]">menu (⋮)</strong> icon.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4F4F5]" />
                        <span>
                          Tap <strong className="text-[#F4F4F5]">Install app</strong> or <strong className="text-[#F4F4F5]">Add to Home screen</strong>.
                        </span>
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#0B0C0E] p-3.5 space-y-2">
                    <div className="text-xs font-semibold text-[#E5A93B]">iPhone &amp; iPad (Safari)</div>
                    <ol className="space-y-1.5 text-xs leading-relaxed">
                      <li className="flex items-start gap-2">
                        <Share className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F4F4F5]" />
                        <span>
                          Tap <strong className="text-[#F4F4F5]">Share</strong> → <strong className="text-[#F4F4F5]">Add to Home Screen</strong> → <strong className="text-[#F4F4F5]">Add</strong>.
                        </span>
                      </li>
                    </ol>
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg bg-white/[0.08] px-4 py-2 text-xs font-semibold text-[#F4F4F5] hover:bg-white/[0.14] transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
