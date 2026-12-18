import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { CallParticipant } from '../types/teleparty';

interface CallTileProps {
  participant: CallParticipant;
}

const CallTile: React.FC<CallTileProps> = ({ participant }) => {
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;
    if (participant.stream) {
      if (el.srcObject !== participant.stream) {
        el.srcObject = participant.stream;
      }
      el.play().catch((err) => {
        if (!participant.isSelf && err && err.name === 'NotAllowedError') {
          el.muted = true;
          setAudioBlocked(true);
          void el.play().catch(() => {});
        }
      });
    } else {
      el.srcObject = null;
    }
  }, [participant.isSelf, participant.stream]);

  const handleUnmuteRemote = () => {
    const el = videoElRef.current;
    if (!el) return;
    el.muted = false;
    setAudioBlocked(false);
    void el.play().catch(() => {});
  };

  const hasLiveVideo =
    participant.camOn &&
    Boolean(participant.stream && participant.stream.getVideoTracks().length > 0);

  return (
    <div className="relative aspect-video overflow-hidden rounded-lg border border-white/[0.08] bg-[#0B0C0E]">
      <video
        ref={videoElRef}
        playsInline
        webkit-playsinline="true"
        autoPlay
        muted={Boolean(participant.isSelf)}
        className={`h-full w-full object-cover ${
          participant.isSelf ? 'scale-x-[-1]' : ''
        } ${hasLiveVideo ? 'block' : 'hidden'}`}
      />

      {!hasLiveVideo && (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#101217]">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-[#0B0C0E]"
            style={{ backgroundColor: participant.color }}
          >
            {participant.name.slice(0, 2).toUpperCase()}
          </div>
          <span className="text-[11px] text-[#9CA3AF]">Camera off</span>
        </div>
      )}

      {audioBlocked && !participant.isSelf && (
        <button
          type="button"
          onClick={handleUnmuteRemote}
          className="absolute inset-x-2 top-2 z-10 inline-flex items-center justify-center gap-1 rounded bg-[#E5A93B] px-2 py-1 text-[11px] font-semibold text-[#0B0C0E] cursor-pointer"
        >
          <Volume2 className="h-3 w-3" />
          <span>Tap to hear</span>
        </button>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2.5 py-1.5 text-[11px]">
        <span className="font-medium text-[#F4F4F5] truncate">
          {participant.isSelf ? `${participant.name} (You)` : participant.name}
        </span>
        <span className="shrink-0 text-[#9CA3AF]">
          {participant.micOn ? (
            <Mic className="h-3 w-3 text-[#34D399]" />
          ) : (
            <MicOff className="h-3 w-3 text-[#FCA5A5]" />
          )}
        </span>
      </div>
    </div>
  );
};

interface CallPanelProps {
  selfId: string;
  selfColor: string;
  displayName: string;
  localCallStream: MediaStream | null;
  isInCall: boolean;
  isCamOn: boolean;
  isMicOn: boolean;
  remoteCallParticipants: CallParticipant[];
  callError: string | null;
  onStartCall: (withVideo: boolean) => Promise<void>;
  onLeaveCall: () => Promise<void>;
  onToggleCam: () => Promise<void>;
  onToggleMic: () => void;
  onSwitchCamera: () => Promise<void>;
}

export const CallPanel: React.FC<CallPanelProps> = ({
  selfId,
  selfColor,
  displayName,
  localCallStream,
  isInCall,
  isCamOn,
  isMicOn,
  remoteCallParticipants,
  callError,
  onStartCall,
  onLeaveCall,
  onToggleCam,
  onToggleMic,
  onSwitchCamera,
}) => {
  const [busy, setBusy] = useState(false);

  const handleJoin = async (withVideo: boolean) => {
    setBusy(true);
    try {
      await onStartCall(withVideo);
    } catch {
      // callError is displayed from hook
    } finally {
      setBusy(false);
    }
  };

  const allParticipants: CallParticipant[] = [
    ...(isInCall
      ? [
          {
            peerId: selfId,
            name: displayName,
            color: selfColor,
            camOn: isCamOn,
            micOn: isMicOn,
            active: true,
            stream: localCallStream,
            isSelf: true,
          },
        ]
      : []),
    ...remoteCallParticipants,
  ];

  return (
    <div className="border-b border-white/[0.08] bg-[#101216] p-3">
      {!isInCall ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#F4F4F5]">Peer Video &amp; Voice Call</div>
              <div className="text-[11px] text-[#9CA3AF]">
                {remoteCallParticipants.length > 0
                  ? `${remoteCallParticipants.length} in call right now`
                  : 'Direct encrypted WebRTC cam & mic'}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleJoin(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5A93B] px-3 py-1.5 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-50 cursor-pointer whitespace-nowrap min-h-[36px]"
              >
                <Video className="h-3.5 w-3.5" />
                <span>Video Call</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleJoin(false)}
                aria-label="Join voice only call"
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer whitespace-nowrap min-h-[36px]"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Voice</span>
              </button>
            </div>
          </div>

          {remoteCallParticipants.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {remoteCallParticipants.map((p) => (
                <CallTile key={p.peerId} participant={p} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div
            className={`grid gap-2 ${
              allParticipants.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
            }`}
          >
            {allParticipants.map((p) => (
              <CallTile key={p.peerId} participant={p} />
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMic}
                aria-label={isMicOn ? 'Mute microphone' : 'Unmute microphone'}
                className={`inline-flex items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer min-h-[38px] min-w-[38px] ${
                  isMicOn
                    ? 'border-white/[0.12] bg-white/[0.04] text-[#F4F4F5] hover:bg-white/[0.08]'
                    : 'border-[#DC2626]/40 bg-[#DC2626]/15 text-[#FCA5A5]'
                }`}
              >
                {isMicOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => void onToggleCam()}
                aria-label={isCamOn ? 'Turn off camera' : 'Turn on camera'}
                className={`inline-flex items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer min-h-[38px] min-w-[38px] ${
                  isCamOn
                    ? 'border-white/[0.12] bg-white/[0.04] text-[#F4F4F5] hover:bg-white/[0.08]'
                    : 'border-[#DC2626]/40 bg-[#DC2626]/15 text-[#FCA5A5]'
                }`}
              >
                {isCamOn ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
              </button>

              {isCamOn && (
                <button
                  type="button"
                  onClick={() => void onSwitchCamera()}
                  aria-label="Flip camera"
                  title="Flip front/back camera"
                  className="inline-flex items-center justify-center rounded-lg border border-white/[0.12] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.08] cursor-pointer min-h-[38px] min-w-[38px]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void onLeaveCall()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b91c1c] cursor-pointer min-h-[38px]"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              <span>Leave Call</span>
            </button>
          </div>
        </div>
      )}

      {callError && (
        <div className="mt-2 rounded border border-[#DC2626]/40 bg-[#DC2626]/10 px-2.5 py-1.5 text-[11px] text-[#FCA5A5]">
          {callError}
        </div>
      )}
    </div>
  );
};
