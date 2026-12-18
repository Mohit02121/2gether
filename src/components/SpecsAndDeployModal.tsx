import React, { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface SpecsAndDeployModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SpecsAndDeployModal: React.FC<SpecsAndDeployModalProps> = ({ isOpen, onClose }) => {
  const [tab, setTab] = useState<'requirements' | 'deploy'>('requirements');
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  if (!isOpen) return null;

  const copyCommand = async (id: string, cmd: string) => {
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(cmd);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = cmd;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedCmd(id);
      window.setTimeout(() => setCopiedCmd(null), 1600);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="specs-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#131519]">
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 id="specs-modal-title" className="font-display text-lg font-bold text-[#F4F4F5]">
              Requirements &amp; Zero-Server Deployment
            </h2>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">
              Complete architecture specification and static hosting instructions for all platforms.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close specification modal"
            className="rounded-lg p-2 text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F4F4F5] cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-white/[0.08] px-5 py-2.5">
          <div className="inline-grid grid-cols-2 gap-1 rounded-lg bg-[#0B0C0E] p-1">
            <button
              type="button"
              onClick={() => setTab('requirements')}
              className={`rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer min-h-[36px] ${
                tab === 'requirements'
                  ? 'bg-[#1D2028] text-[#F4F4F5]'
                  : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
              }`}
            >
              Full Requirements Spec
            </button>
            <button
              type="button"
              onClick={() => setTab('deploy')}
              className={`rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer min-h-[36px] ${
                tab === 'deploy'
                  ? 'bg-[#1D2028] text-[#F4F4F5]'
                  : 'text-[#9CA3AF] hover:text-[#F4F4F5]'
              }`}
            >
              Static Deploy Guide
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 text-sm text-[#D1D5DB] leading-relaxed">
          {tab === 'requirements' ? (
            <>
              <section className="space-y-2">
                <h3 className="font-display text-base font-semibold text-[#F4F4F5]">
                  01. Serverless Peer-to-Peer Topology
                </h3>
                <p className="text-xs sm:text-sm text-[#9CA3AF]">
                  Teleparty Plus operates as a 100% static client-side Single Page Application. No WebSocket signaling server, database, or backend relay is required.
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
                  <li>
                    <strong className="text-[#F4F4F5]">Bundled SDP Handshake:</strong> WebRTC waits for ICE gathering completion (with public STUN servers) and compresses the full SDP + candidates into a single URL-safe <code className="font-mono text-[#E5A93B]">TP1:</code> token using native <code className="font-mono">CompressionStream</code>.
                  </li>
                  <li>
                    <strong className="text-[#F4F4F5]">Multi-Guest Star Hub:</strong> The Host manages independent <code className="font-mono">RTCPeerConnection</code> slots and relays state, chat, and reactions across all connected guests.
                  </li>
                  <li>
                    <strong className="text-[#F4F4F5]">Same-Device Discovery:</strong> Optional <code className="font-mono">BroadcastChannel</code> listener automates the WebRTC handshake in 1 click when testing across multiple tabs on one device.
                  </li>
                </ul>
              </section>

              <section className="space-y-2 border-t border-white/[0.08] pt-4">
                <h3 className="font-display text-base font-semibold text-[#F4F4F5]">
                  02. Real-Time Video Synchronization Engine
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
                  <li>
                    <strong className="text-[#F4F4F5]">RTT &amp; Clock Offset Compensation:</strong> Periodic <code className="font-mono">ping</code>/<code className="font-mono">pong</code> packets measure round-trip latency and clock skew so target playback time adjusts by half-RTT.
                  </li>
                  <li>
                    <strong className="text-[#F4F4F5]">Smooth Micro-Drift Correction:</strong> Drift between 140ms and 450ms gently nudges <code className="font-mono">playbackRate</code> (0.96x / 1.04x); drift over 450ms performs an exact seek.
                  </li>
                  <li>
                    <strong className="text-[#F4F4F5]">Anti-Echo Guard:</strong> Incoming sync events suppress local event re-emission for 500ms to prevent feedback loops.
                  </li>
                </ul>
              </section>

              <section className="space-y-2 border-t border-white/[0.08] pt-4">
                <h3 className="font-display text-base font-semibold text-[#F4F4F5]">
                  03. Universal Platform Support (Android, iOS, Mac, Windows, Linux)
                </h3>
                <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
                  <li>
                    <strong className="text-[#F4F4F5]">iOS &amp; Android Inline Playback:</strong> Uses <code className="font-mono">playsInline</code> + <code className="font-mono">webkit-playsinline</code> and automatic muted fallback with a one-tap unmute control when mobile browsers restrict unmuted remote play.
                  </li>
                  <li>
                    <strong className="text-[#F4F4F5]">5 Media Modes:</strong> Direct MP4/WebM URLs, YouTube embeds, Netflix Watch Party (via bundled zero-server Chrome/Edge Sync Bridge extension or Screen Share), local video files, and an offline procedural calibration reel.
                  </li>
                </ul>
              </section>
            </>
          ) : (
            <div className="space-y-5">
              <p className="text-xs sm:text-sm text-[#9CA3AF]">
                Because all signaling, chat, and video sync run directly in the browser via WebRTC, deploying Teleparty Plus requires only static file hosting (HTTPS is required for WebRTC media capture on remote hosts).
              </p>

              {[
                {
                  id: 'build',
                  title: '1. Build Static Bundle',
                  cmd: 'npm install && npm run build',
                  note: 'Outputs a self-contained static site into dist/ with zero server runtime needed.',
                },
                {
                  id: 'vercel',
                  title: '2. Deploy to Vercel or Netlify (1 Command)',
                  cmd: 'npx vercel --prod',
                  note: 'Or drag-and-drop the dist/ folder directly onto Netlify Drop, Cloudflare Pages, or GitHub Pages.',
                },
                {
                  id: 'nginx',
                  title: '3. Self-Host Locally (Static Server)',
                  cmd: 'npx serve dist -s -l 3000',
                  note: 'Serves the SPA locally. Note: phone browsers block Camera/Mic on plain http://192.168.x.x IPs—use Step 4 for instant HTTPS.',
                },
                {
                  id: 'tunnel',
                  title: '4. Instant HTTPS for Phones & Distant Friends',
                  cmd: 'cloudflared tunnel --url http://localhost:3000',
                  note: 'Gives an instant https://...trycloudflare.com link that unlocks Camera/Mic video calling, Screen Share, and 1-click Copy anywhere in the world.',
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-white/[0.08] bg-[#0B0C0E] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-semibold text-[#F4F4F5]">{item.title}</h4>
                    <button
                      type="button"
                      onClick={() => void copyCommand(item.id, item.cmd)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#E5A93B] hover:underline cursor-pointer"
                    >
                      {copiedCmd === item.id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="overflow-x-auto rounded bg-[#131519] px-3 py-2 font-mono text-xs text-[#F4F4F5]">
                    {item.cmd}
                  </pre>
                  <p className="text-xs text-[#9CA3AF]">{item.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
