import React from 'react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  onOpenConnect: () => void;
  onOpenMediaModal: () => void;
  onOpenSpecsDeploy: () => void;
  onFocusRoom: () => void;
  connectedPeerCount: number;
  roomActive: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenConnect,
  onOpenMediaModal,
  onOpenSpecsDeploy,
  onFocusRoom,
  connectedPeerCount,
  roomActive,
}) => {
  return (
    <header className="sticky top-0 z-30 h-14 border-b border-white/[0.08] bg-[#0B0C0E]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6">
        {/* Zone 1: Brand icon + wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onFocusRoom();
          }}
          className="inline-flex items-center gap-2 font-display text-base sm:text-lg font-bold tracking-tight text-[#F4F4F5] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93B] rounded-lg"
        >
          <img
            src="/assets/aistudio/cowatch_icon_fbd6f390.png"
            alt="cowatch"
            className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg object-cover shadow-sm shrink-0"
          />
          <span>cowatch</span>
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#9CA3AF]">
          <button
            type="button"
            onClick={onFocusRoom}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Screening Room
          </button>
          <button
            type="button"
            onClick={onOpenMediaModal}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Media Sources
          </button>
          <a
            href="#mobile-app"
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Mobile App
          </a>
          <a
            href="#extension"
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Extension
          </a>
          <button
            type="button"
            onClick={onOpenSpecsDeploy}
            className="hover:text-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Deploy Guide
          </button>
        </nav>

        {/* Zone 3: Install App + Primary CTA button */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={onOpenConnect}
            className="inline-flex items-center justify-center rounded-lg bg-[#E5A93B] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[#0B0C0E] hover:bg-[#ebb754] active:scale-[0.99] transition-all whitespace-nowrap shrink-0 cursor-pointer min-h-[38px] sm:min-h-[40px]"
          >
            {roomActive ? (
              `Peers (${connectedPeerCount})`
            ) : (
              <>
                <span className="sm:hidden">Start / Join</span>
                <span className="hidden sm:inline">Start / Join Party</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
