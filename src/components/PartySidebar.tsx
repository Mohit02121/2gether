import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, MessageSquare, Send, Sliders, Users } from 'lucide-react';
import {
  CallParticipant,
  ChatMessage,
  ControlPolicy,
  PeerInfo,
  PeerRole,
  SyncLogEntry,
} from '../types/teleparty';
import { formatRoomCode } from '../lib/roomCode';
import { CallPanel } from './CallPanel';

interface PartySidebarProps {
  roomName: string;
  role: PeerRole;
  roomActive: boolean;
  roomCode?: string;
  displayName: string;
  onChangeDisplayName: (name: string) => void;
  controlPolicy: ControlPolicy;
  onUpdateControlPolicy: (policy: ControlPolicy) => void;
  peers: PeerInfo[];
  messages: ChatMessage[];
  typingPeers: Record<string, string>;
  syncLogs: SyncLogEntry[];
  lastDriftMs: number | null;
  onSendChat: (text: string) => void;
  onSendTyping: (isTyping: boolean) => void;
  onOpenConnect: () => void;
  selfId: string;
  selfColor: string;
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
  chatSoundEnabled?: boolean;
  onToggleChatSound?: () => void;
  floatingCallCardsActive?: boolean;
}

type SidebarTab = 'chat' | 'peers' | 'sync';

function formatClockTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const PartySidebar: React.FC<PartySidebarProps> = ({
  roomName,
  role,
  roomActive,
  roomCode = '',
  displayName,
  onChangeDisplayName,
  controlPolicy,
  onUpdateControlPolicy,
  peers,
  messages,
  typingPeers,
  syncLogs,
  lastDriftMs,
  onSendChat,
  onSendTyping,
  onOpenConnect,
  selfId,
  selfColor,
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
  chatSoundEnabled = true,
  onToggleChatSound,
  floatingCallCardsActive = false,
}) => {
  const [activeTab, setActiveTab] = useState<SidebarTab>('chat');
  const [draft, setDraft] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onSendTyping(val.trim().length > 0);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      onSendTyping(false);
    }, 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendChat(draft);
    setDraft('');
    onSendTyping(false);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
    }
  };

  const typingNames = Object.values(typingPeers);

  return (
    <aside className="flex flex-col rounded-xl border border-white/[0.08] bg-[#131519] h-[520px] lg:h-[calc(100vh-7.5rem)] lg:min-h-[560px]">
      {/* Room Header + Segmented Tabs */}
      <div className="border-b border-white/[0.08] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-[#F4F4F5] truncate">
              {roomActive ? roomName : 'Solo Preview'}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9CA3AF]">
              <span>{roomActive ? (role === 'host' ? 'Host' : 'Guest') : 'Offline'}</span>
              {roomActive && roomCode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[#E5A93B] tabular-nums">
                    Code {formatRoomCode(roomCode)}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {peers.length || 1} {peers.length === 1 ? 'viewer' : 'viewers'}
              </span>
              {lastDriftMs !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Drift {lastDriftMs}ms</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleChatSound && (
              <button
                type="button"
                onClick={onToggleChatSound}
                title={chatSoundEnabled ? 'Mute chat sound alerts' : 'Unmute chat sound alerts'}
                aria-label={chatSoundEnabled ? 'Mute chat sound alerts' : 'Unmute chat sound alerts'}
                className={`inline-flex items-center justify-center rounded-lg border p-1.5 cursor-pointer min-h-[36px] min-w-[36px] ${
                  chatSoundEnabled
                    ? 'border-white/[0.12] text-[#E5A93B] hover:bg-white/[0.06]'
                    : 'border-white/[0.1] text-[#6B7280] hover:text-[#F4F4F5] hover:bg-white/[0.06]'
                }`}
              >
                {chatSoundEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenConnect}
              className="rounded-lg border border-white/[0.12] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] hover:bg-white/[0.06] whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
            >
              {roomActive ? 'Invite' : 'Connect'}
            </button>
          </div>
        </div>

        {/* Segmented Control */}
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-[#0B0C0E] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
              activeTab === 'chat'
                ? 'bg-[#1D2028] text-[#F4F4F5]'
                : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('peers')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
              activeTab === 'peers'
                ? 'bg-[#1D2028] text-[#F4F4F5]'
                : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Peers ({peers.length || 1})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sync')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
              activeTab === 'sync'
                ? 'bg-[#1D2028] text-[#F4F4F5]'
                : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      <CallPanel
        selfId={selfId}
        selfColor={selfColor}
        displayName={displayName}
        localCallStream={localCallStream}
        isInCall={isInCall}
        isCamOn={isCamOn}
        isMicOn={isMicOn}
        remoteCallParticipants={remoteCallParticipants}
        callError={callError}
        onStartCall={onStartCall}
        onLeaveCall={onLeaveCall}
        onToggleCam={onToggleCam}
        onToggleMic={onToggleMic}
        onSwitchCamera={onSwitchCamera}
        hideTiles={floatingCallCardsActive}
      />

      {activeTab === 'chat' && (
        <>
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-medium text-[#F4F4F5]">Party chat is ready</p>
                <p className="mt-1 text-xs text-[#9CA3AF] leading-relaxed">
                  Messages travel directly peer-to-peer over WebRTC DataChannels with zero server logging.
                </p>
              </div>
            ) : (
              messages.map((m) =>
                m.isSystem ? (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 text-xs text-[#9CA3AF] py-0.5"
                  >
                    <span>{m.text}</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#6B7280] shrink-0">
                      {formatClockTime(m.timestamp)}
                    </span>
                  </div>
                ) : (
                  <div key={m.id} className="space-y-0.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className="text-xs font-semibold truncate"
                        style={{ color: m.senderColor }}
                      >
                        {m.senderName}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#6B7280] shrink-0">
                        {formatClockTime(m.timestamp)}
                      </span>
                    </div>
                    <p className="text-sm text-[#F4F4F5] break-words leading-snug">{m.text}</p>
                  </div>
                )
              )
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-white/[0.08] p-3">
            {typingNames.length > 0 && (
              <p className="mb-1.5 text-[11px] text-[#9CA3AF] truncate">
                {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
              </p>
            )}
            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder={roomActive ? 'Send a message to the party...' : 'Type a local note or connect peers...'}
                className="flex-1 rounded-lg border border-white/[0.1] bg-[#0B0C0E] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6B7280] focus:border-[#E5A93B] focus:outline-none min-h-[44px]"
              />
              <button
                type="submit"
                aria-label="Send message"
                disabled={!draft.trim()}
                className="inline-flex items-center justify-center rounded-lg bg-[#E5A93B] p-2.5 text-[#0B0C0E] hover:bg-[#ebb754] disabled:opacity-40 cursor-pointer min-h-[44px] min-w-[44px]"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </>
      )}

      {activeTab === 'peers' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {!roomActive ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-medium text-[#F4F4F5]">Not connected to any peers</p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                Create a party or join with an invite link to connect directly via WebRTC.
              </p>
              <button
                type="button"
                onClick={onOpenConnect}
                className="mt-4 rounded-lg bg-[#E5A93B] px-4 py-2 text-xs font-semibold text-[#0B0C0E] hover:bg-[#ebb754] cursor-pointer min-h-[40px]"
              >
                Start or Join Party
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {peers.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3 first:pt-1">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-[#F4F4F5] truncate">{p.name}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-[#9CA3AF]">
                      <span>{p.role === 'host' ? 'Host' : 'Guest'}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          p.connectionState === 'connected'
                            ? 'text-[#34D399]'
                            : p.connectionState === 'failed'
                              ? 'text-[#FCA5A5]'
                              : 'text-[#E5A93B]'
                        }
                      >
                        {p.connectionState}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs tabular-nums text-[#9CA3AF] shrink-0">
                    {p.rttMs !== null ? `${p.rttMs} ms` : '—'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'sync' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
          {/* Display Name */}
          <div className="space-y-1.5">
            <label htmlFor="tp-display-name" className="block text-xs font-medium text-[#9CA3AF]">
              Your display name
            </label>
            <input
              id="tp-display-name"
              type="text"
              maxLength={28}
              value={displayName}
              onChange={(e) => onChangeDisplayName(e.target.value)}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0C0E] px-3 py-2 text-sm text-[#F4F4F5] focus:border-[#E5A93B] focus:outline-none min-h-[42px]"
            />
          </div>

          {/* Playback Control Policy */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#9CA3AF]">Playback control policy</span>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0C0E] p-1">
              <button
                type="button"
                disabled={role !== 'host'}
                onClick={() => onUpdateControlPolicy('everyone')}
                className={`rounded-md px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed min-h-[38px] ${
                  controlPolicy === 'everyone'
                    ? 'bg-[#1D2028] text-[#F4F4F5]'
                    : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
                }`}
              >
                Everyone
              </button>
              <button
                type="button"
                disabled={role !== 'host'}
                onClick={() => onUpdateControlPolicy('host-only')}
                className={`rounded-md px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed min-h-[38px] ${
                  controlPolicy === 'host-only'
                    ? 'bg-[#1D2028] text-[#F4F4F5]'
                    : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
                }`}
              >
                Host Only
              </button>
            </div>
            {role !== 'host' && (
              <p className="text-[11px] text-[#6B7280]">Only the party host can change control policy.</p>
            )}
          </div>

          {/* Sync Event History */}
          <div className="space-y-2 border-t border-white/[0.08] pt-4">
            <h3 className="text-xs font-medium text-[#9CA3AF]">Recent WebRTC sync events</h3>
            {syncLogs.length === 0 ? (
              <p className="text-xs text-[#6B7280]">
                Play, pause, or seek actions synchronized across peers will appear here.
              </p>
            ) : (
              <div className="space-y-2">
                {syncLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-2 text-xs border-b border-white/[0.04] pb-2"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#F4F4F5]">{entry.actor}</span>{' '}
                      <span className="text-[#E5A93B]">{entry.action}</span>
                      <div className="text-[11px] text-[#9CA3AF] truncate">{entry.detail}</div>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-[#6B7280] shrink-0">
                      {formatClockTime(entry.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
