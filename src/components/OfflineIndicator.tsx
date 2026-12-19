import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl border border-[#E5A93B]/50 bg-[#131519]/95 px-4 py-2.5 text-xs font-medium text-[#F4F4F5] shadow-2xl backdrop-blur-md"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#E5A93B]" />
      <span>You&apos;re offline — cached app loaded. Reconnect to sync rooms &amp; video calls.</span>
    </div>
  );
};
