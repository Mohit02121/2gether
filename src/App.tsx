import React, { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { ConnectModal } from './components/ConnectModal';
import { Header } from './components/Header';
import { PartySidebar } from './components/PartySidebar';
import { SpecsAndDeployModal } from './components/SpecsAndDeployModal';
import { VideoStage } from './components/VideoStage';
import { useTelepartyP2P } from './hooks/useTelepartyP2P';
import {
  playMessageChime,
  requestBrowserNotificationPermission,
  showBrowserChatNotification,
  unlockNotificationAudio,
} from './lib/notifications';

const BASE_TITLE = 'Teleparty Plus — Peer-to-Peer Watch Party';
const SOUND_PREF_KEY = 'tp_plus_chat_sound';

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const p2p = useTelepartyP2P(videoRef);

  const [connectOpen, setConnectOpen] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [showMediaChooser, setShowMediaChooser] = useState(false);
  const [initialRoomCode, setInitialRoomCode] = useState<string | undefined>(undefined);
  const [initialInviteToken, setInitialInviteToken] = useState<string | undefined>(undefined);

  const [chatSoundEnabled, setChatSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      return saved !== '0';
    } catch {
      return true;
    }
  });
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatToast, setChatToast] = useState<{
    id: string;
    senderName: string;
    senderColor: string;
    text: string;
  } | null>(null);

  const lastSeenMsgIdRef = useRef<string | null>(
    p2p.messages.length > 0 ? p2p.messages[p2p.messages.length - 1].id : null
  );
  const toastTimerRef = useRef<number | null>(null);

  const handleToggleChatSound = () => {
    unlockNotificationAudio();
    setChatSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      if (next) {
        requestBrowserNotificationPermission();
        playMessageChime();
      }
      return next;
    });
  };

  // Unlock Web Audio on first user interaction so iPadOS/iOS & Chrome allow chat chimes
  useEffect(() => {
    const onFirstGesture = () => {
      unlockNotificationAudio();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstGesture);
  }, []);

  // Reset unread count and tab title when user returns to this tab
  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) {
        setUnreadCount(0);
        document.title = BASE_TITLE;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.title = BASE_TITLE;
    };
  }, []);

  // Update tab title with unread count while hidden
  useEffect(() => {
    if (unreadCount > 0 && document.hidden) {
      document.title = `(${unreadCount}) New message — Teleparty Plus`;
    } else if (!document.hidden) {
      document.title = BASE_TITLE;
    }
  }, [unreadCount]);

  // Play chime + show toast + notify when someone else sends a chat message
  useEffect(() => {
    if (p2p.messages.length === 0) return;
    const newest = p2p.messages[p2p.messages.length - 1];
    if (newest.id === lastSeenMsgIdRef.current) return;

    // Collect all unseen messages since last seen ID (or just newest if first time)
    let unseen = [newest];
    if (lastSeenMsgIdRef.current) {
      const idx = p2p.messages.findIndex((m) => m.id === lastSeenMsgIdRef.current);
      if (idx >= 0) {
        unseen = p2p.messages.slice(idx + 1);
      }
    }
    lastSeenMsgIdRef.current = newest.id;

    const incomingFromOthers = unseen.filter(
      (m) => !m.isSystem && m.senderId !== p2p.selfId
    );
    if (incomingFromOthers.length === 0) return;

    const latestIncoming = incomingFromOthers[incomingFromOthers.length - 1];

    if (chatSoundEnabled) {
      playMessageChime();
    }

    setChatToast({
      id: latestIncoming.id,
      senderName: latestIncoming.senderName,
      senderColor: latestIncoming.senderColor,
      text: latestIncoming.text,
    });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setChatToast(null);
    }, 4200);

    if (document.hidden) {
      setUnreadCount((c) => c + incomingFromOthers.length);
      showBrowserChatNotification(latestIncoming.senderName, latestIncoming.text);
    }
  }, [chatSoundEnabled, p2p.messages, p2p.selfId]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Auto-detect #room=<digits> or #join=<token> in URL hash across Android, iOS, iPad, and desktop browsers
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#room=')) {
      const code = decodeURIComponent(hash.slice('#room='.length)).replace(/\D/g, '').slice(0, 8);
      if (code) {
        setInitialRoomCode(code);
        setConnectOpen(true);
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    } else if (hash.startsWith('#join=')) {
      const token = decodeURIComponent(hash.slice('#join='.length));
      if (token) {
        setInitialInviteToken(token);
        setConnectOpen(true);
        // Clean hash from address bar without reloading
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    }
  }, []);

  // Desktop keyboard shortcuts (ignored while typing in form controls)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const video = videoRef.current;
      if (!video || p2p.media.mode === 'none') return;

      if (e.code === 'Space') {
        if (!p2p.canControlPlayback) return;
        e.preventDefault();
        if (video.paused) {
          void video.play().catch(() => {});
        } else {
          video.pause();
        }
      } else if (e.key.toLowerCase() === 'm') {
        video.muted = !video.muted;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [p2p]);

  const connectedPeerCount = p2p.peers.filter((p) => p.connectionState === 'connected').length || 1;
  const activeInviteUrl = p2p.roomCode
    ? `${window.location.origin}${window.location.pathname}#room=${p2p.roomCode}`
    : p2p.inviteSlots.find((s) => s.status === 'waiting-answer')?.inviteUrl ||
      p2p.inviteSlots[0]?.inviteUrl ||
      '';

  return (
    <div id="top" className="min-h-screen bg-[#0B0C0E] text-[#F4F4F5] flex flex-col">
      <Header
        onOpenConnect={() => setConnectOpen(true)}
        onOpenMediaModal={() => setShowMediaChooser(true)}
        onOpenSpecsDeploy={() => setSpecsOpen(true)}
        onFocusRoom={() => {
          setConnectOpen(false);
          setSpecsOpen(false);
        }}
        connectedPeerCount={connectedPeerCount}
        roomActive={p2p.roomActive}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_380px] lg:items-start">
          <VideoStage
            videoRef={videoRef}
            media={p2p.media}
            remoteMediaStream={p2p.remoteMediaStream}
            localBroadcastStream={p2p.localBroadcastStream}
            canControlPlayback={p2p.canControlPlayback}
            role={p2p.role}
            roomActive={p2p.roomActive}
            roomCode={p2p.roomCode}
            controlPolicy={p2p.controlPolicy}
            peers={p2p.peers}
            inviteUrl={activeInviteUrl}
            reactions={p2p.reactions}
            onEmitSync={p2p.emitVideoSync}
            remoteSyncCommand={p2p.remoteSyncCommand}
            onSendReaction={p2p.sendReaction}
            onSendChat={p2p.sendChatMessage}
            onUpdateControlPolicy={p2p.updateControlPolicy}
            onCreatePartyFromNetflix={async (url, title) => {
              await p2p.loadVideoUrl(url, title || 'Watch Party');
              if (!p2p.roomActive) {
                await p2p.createPartyWithRoomCode(title || p2p.roomName);
              }
            }}
            roomName={p2p.roomName}
            peerCount={connectedPeerCount}
            messages={p2p.messages}
            onLoadUrl={p2p.loadVideoUrl}
            onLoadFile={(file) => p2p.loadLocalFile(file, false)}
            onStartScreenShare={p2p.startScreenShare}
            onStartDemoReel={p2p.startDemoReel}
            onBroadcastFileStream={p2p.broadcastCurrentVideoElement}
            onStopBroadcast={p2p.stopLocalBroadcast}
            onOpenConnect={() => setConnectOpen(true)}
            showMediaChooser={showMediaChooser}
            setShowMediaChooser={setShowMediaChooser}
            isInCall={p2p.isInCall}
            selfId={p2p.selfId}
            selfColor={p2p.selfColor}
            displayName={p2p.displayName}
            localCallStream={p2p.localCallStream}
            isCamOn={p2p.isCamOn}
            isMicOn={p2p.isMicOn}
            remoteCallParticipants={p2p.remoteCallParticipants}
            onToggleMic={p2p.toggleMicrophone}
            onToggleCam={p2p.toggleCamera}
            onStartCall={p2p.startCall}
            onLeaveCall={p2p.leaveCall}
            callError={p2p.callError}
            onDismissCallError={p2p.clearCallError}
            onToggleVideoCallQuick={() => {
              if (p2p.isInCall) {
                void p2p.leaveCall();
              } else {
                void p2p.startCall(true).catch(() => {});
              }
            }}
          />

          <PartySidebar
            roomName={p2p.roomName}
            role={p2p.role}
            roomActive={p2p.roomActive}
            roomCode={p2p.roomCode}
            displayName={p2p.displayName}
            onChangeDisplayName={p2p.setDisplayName}
            controlPolicy={p2p.controlPolicy}
            onUpdateControlPolicy={p2p.updateControlPolicy}
            peers={p2p.peers}
            messages={p2p.messages}
            typingPeers={p2p.typingPeers}
            syncLogs={p2p.syncLogs}
            lastDriftMs={p2p.lastDriftMs}
            onSendChat={p2p.sendChatMessage}
            onSendTyping={p2p.sendTyping}
            onOpenConnect={() => setConnectOpen(true)}
            selfId={p2p.selfId}
            selfColor={p2p.selfColor}
            localCallStream={p2p.localCallStream}
            isInCall={p2p.isInCall}
            isCamOn={p2p.isCamOn}
            isMicOn={p2p.isMicOn}
            remoteCallParticipants={p2p.remoteCallParticipants}
            callError={p2p.callError}
            onStartCall={p2p.startCall}
            onLeaveCall={p2p.leaveCall}
            onToggleCam={p2p.toggleCamera}
            onToggleMic={p2p.toggleMicrophone}
            onSwitchCamera={p2p.switchCamera}
            chatSoundEnabled={chatSoundEnabled}
            onToggleChatSound={handleToggleChatSound}
            floatingCallCardsActive={true}
          />
        </div>

        {/* Mobile-friendly quick links below main workspace */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-xs text-[#9CA3AF]">
          <div className="flex flex-wrap items-center gap-2">
            <span>Direct WebRTC Peer-to-Peer</span>
            <span aria-hidden="true">·</span>
            <span>No External Signaling Server</span>
            <span aria-hidden="true">·</span>
            <span>Android, iOS, macOS, Windows &amp; Linux</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowMediaChooser(true)}
              className="text-[#F4F4F5] hover:text-[#E5A93B] cursor-pointer py-1 md:hidden"
            >
              Media Sources
            </button>
            <button
              type="button"
              onClick={() => setSpecsOpen(true)}
              className="text-[#F4F4F5] hover:text-[#E5A93B] cursor-pointer py-1"
            >
              Requirements &amp; Deploy Guide
            </button>
          </div>
        </div>
      </main>

      {/* Incoming Chat Message Notification Toast */}
      {chatToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 z-50 flex max-w-xs items-start gap-2.5 rounded-xl border border-[#E5A93B]/55 bg-[#131519]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
        >
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A93B]" />
          <div className="min-w-0 flex-1">
            <div
              className="text-xs font-semibold truncate"
              style={{ color: chatToast.senderColor }}
            >
              {chatToast.senderName}
            </div>
            <p className="mt-0.5 text-xs text-[#F4F4F5] break-words line-clamp-2">
              {chatToast.text}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setChatToast(null)}
            aria-label="Dismiss notification"
            className="rounded p-0.5 text-[#9CA3AF] hover:text-[#F4F4F5] cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <ConnectModal
        isOpen={connectOpen}
        onClose={() => setConnectOpen(false)}
        role={p2p.role}
        roomName={p2p.roomName}
        setRoomName={p2p.setRoomName}
        displayName={p2p.displayName}
        setDisplayName={p2p.setDisplayName}
        roomActive={p2p.roomActive}
        roomCode={p2p.roomCode}
        roomCodeStatus={p2p.roomCodeStatus}
        inviteSlots={p2p.inviteSlots}
        guestReturnToken={p2p.guestReturnToken}
        guestConnectionState={p2p.guestConnectionState}
        localTabRooms={p2p.localTabRooms}
        initialRoomCode={initialRoomCode}
        initialInviteToken={initialInviteToken}
        iceDiagnostic={p2p.iceDiagnostic}
        turnConfig={p2p.turnConfig}
        onUpdateTurnConfig={p2p.updateTurnConfig}
        onCreatePartyWithCode={p2p.createPartyWithRoomCode}
        onJoinWithRoomCode={p2p.joinWithRoomCode}
        onCreateParty={p2p.createPartyRoom}
        onCreateAdditionalInvite={p2p.createAdditionalInvite}
        onAcceptReturnToken={p2p.acceptGuestReturnToken}
        onJoinWithInviteToken={p2p.joinWithInviteToken}
        onJoinLocalTabRoom={p2p.joinLocalTabRoom}
        onDisconnect={p2p.disconnectParty}
      />

      <SpecsAndDeployModal isOpen={specsOpen} onClose={() => setSpecsOpen(false)} />
    </div>
  );
}
