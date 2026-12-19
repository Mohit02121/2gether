import React, { useEffect, useRef, useState } from 'react';
import { ConnectModal } from './components/ConnectModal';
import { Header } from './components/Header';
import { PartySidebar } from './components/PartySidebar';
import { SpecsAndDeployModal } from './components/SpecsAndDeployModal';
import { VideoStage } from './components/VideoStage';
import { useTelepartyP2P } from './hooks/useTelepartyP2P';

export default function App() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const p2p = useTelepartyP2P(videoRef);

  const [connectOpen, setConnectOpen] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [showMediaChooser, setShowMediaChooser] = useState(false);
  const [initialRoomCode, setInitialRoomCode] = useState<string | undefined>(undefined);
  const [initialInviteToken, setInitialInviteToken] = useState<string | undefined>(undefined);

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
              await p2p.loadVideoUrl(url, title || 'Netflix Watch Party');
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
