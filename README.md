# Teleparty Plus

A **zero-server, peer-to-peer (P2P) WebRTC watch party** web application with real-time video synchronization, live media streaming, synchronized chat, and floating reactions. Designed as a pure static single-page app with **no backend or signaling server required**, built to run across **Android, iOS, macOS, Windows, and Linux** browsers.

---

## 1. Full Requirements Specification

### 1.1 Serverless WebRTC Signaling & Topology
- **Zero External Server Requirement:** All peer connections use standard `RTCPeerConnection` with public STUN servers and full ICE candidate bundling (`iceGatheringState === 'complete'`).
- **Compact Shareable Tokens:** Offers and answers are compressed client-side using native `CompressionStream('deflate-raw')` (with automatic `TP0:` fallback on older browsers) into URL-safe `TP1:` tokens and `#join=` invite links.
- **Multi-Guest Star Hub:** The party host maintains independent WebRTC connections per guest (`Map<slotId, PeerConnection>`) and relays playback sync, chat, reactions, and peer rosters across all connected guests.
- **Same-Device Tab Discovery:** An optional `BroadcastChannel` listener detects open parties in other tabs on the same browser for 1-click local testing while still running real `RTCPeerConnection` + `RTCDataChannel` transport.

### 1.2 Real-Time Video Synchronization Engine
- **Ordered DataChannel Sync (`teleparty-sync`):** Synchronizes `play`, `pause`, `seek`, `playbackRate`, and periodic heartbeats.
- **RTT & Clock Offset Compensation:** Periodic `ping` / `pong` frames measure round-trip latency and clock offset so target timestamps compensate for network transit time (`rtt / 2`).
- **Smooth Drift Correction:**
  - Drift between `140ms` and `450ms` gently nudges `playbackRate` (`0.96x` / `1.04x`) without jarring audio skips.
  - Drift above `450ms` executes an exact seek.
- **Anti-Echo Guard:** Incoming remote sync events suppress local event re-emission for `500ms` to prevent infinite feedback loops.
- **Control Policies:** Host can switch between **Everyone** (shared remote) and **Host Only** playback control.

### 1.3 Cross-Platform Media Modes
- **YouTube URL:** Paste any YouTube link (`youtube.com/watch`, `youtu.be/`, `shorts/`, `live/`) to play and sync play, pause, seek, and speed via the official iframe player API.
- **Netflix Watch Party (iPad & Cross-Device):** Paste any Netflix watch/title link (`netflix.com/watch/...`) or choose **Netflix Party**. Zero browser extensions required:
  1. **iPad App 3-2-1 Sync Cue:** Open the native Netflix app in iPad Split View (or PiP) alongside Teleparty Plus, set a start timestamp (`00:00`), and trigger a synchronized `3 · 2 · 1 · GO!` audible beep countdown + live party clock & pause/seek cues across all devices.
  2. **Broadcast Netflix Tab to iPad:** A desktop Host turns off browser Graphics Acceleration and shares the Netflix tab + audio so iPad/mobile guests watch directly inside Teleparty Plus alongside Chat and Video Call.
- **Direct Video URL:** Load any CORS-enabled `.mp4` or `.webm` stream URL (automatically announced to peers).
- **Local Video File:** Select a video from phone or laptop storage (`<input type="file" accept="video/*">`); peers can either sync timestamps on matching local files or, on browsers supporting `captureStream()`, the host can stream the video directly over WebRTC.
- **Screen / Tab Broadcast (`getDisplayMedia`):** Desktop hosts can share a browser tab or window with audio; active peer connections renegotiate automatically over the open `RTCDataChannel`.
- **Built-In Calibration Reel:** Zero-dependency Canvas + Web Audio stream for instant offline sync and stream testing.
- **Mobile & iOS Support:** Uses `playsInline` / `webkit-playsinline`, responsive touch targets (`>= 44px`), native Web Share API (`navigator.share`), and automatic muted fallback with a one-tap unmute button if mobile autoplay blocks unmuted remote playback.

### 1.4 Party Experience & P2P Video/Voice Calls
- **Peer-to-Peer Video & Voice Call:** Join a live encrypted webcam and/or voice call directly alongside the movie using **Video Call** or **Voice** in the Party panel (or the **Video Call** button on the player deck). Supports mic mute, camera toggle, mobile front/back camera switching, and automatic multi-guest forwarding through the host hub.
- Live P2P chat with typing indicators and tabular timestamps.
- Live floating emoji reactions over the video stage.
- Live Peer Roster displaying connection status and measured RTT (`ms`).

---

## 2. How to Use

### Option A: Watch Together Across Different Devices (Android, iOS, Mac, Laptop)
1. **Host:** Click **Start / Join Party** in the top right, enter your name and room name, and click **Create Watch Party**.
2. **Host:** Click **Copy Invite Link** (or **Share** on mobile) and send the link to your friend via WhatsApp, iMessage, Discord, or Telegram.
3. **Guest:** Open the invite link on any browser (Android Chrome, iOS Safari, Mac, or PC). The app automatically reads `#join=...` and generates a **Return Code** (`TP1:...`).
4. **Guest:** Click **Copy Return Code** (or **Share Code**) and send it back to the host.
5. **Host:** Paste the guest's Return Code into the Guest Slot input and click **Connect Guest**. The encrypted P2P connection opens immediately.
6. **Watch:** Choose a media source (**Direct URL**, **Local File**, **Broadcast Screen**, or **Offline Test Reel**). Play, pause, seek, and chat stay synchronized in real time.
7. **Adding More Friends:** Click **Party Peers** -> **New Guest Invite** to pair additional guests into the same party.

### Option B: Quick 1-Click Local Test (Two Tabs on One Device)
1. Open the app in Tab 1, click **Start / Join Party**, and click **Create Watch Party**.
2. Open the app in Tab 2, click **Start / Join Party**, switch to **Join a Party**, and click **1-Click Connect** under the detected local tab room.

### Platform Notes
- **iOS / Android Mobile:** Mobile browsers block unmuted auto-play when triggered remotely. If a guest's video starts muted during remote sync, tap **Tap to Unmute Audio** in the top-right corner of the video.
- **Screen Sharing:** Live screen/tab capture (`getDisplayMedia`) is supported by desktop browsers (Chrome, Edge, Firefox, macOS Safari). Mobile devices can receive live screen broadcasts from a desktop host or synchronize via URL / local file.

---

## 3. How to Deploy (Zero Server Required)

Teleparty Plus compiles into a pure static bundle (`dist/`). Any static host works out of the box—**HTTPS is recommended** (and required by browsers for screen sharing and clipboard APIs on non-localhost domains).

### Local Development
```bash
npm install
npm run dev
```

### Build Static Production Bundle
```bash
npm install
npm run build
```
This produces the static website inside `dist/`.

### Deploy Anywhere in Seconds
- **Vercel:**
  ```bash
  npx vercel --prod
  ```
- **Netlify:**
  ```bash
  npx netlify-cli deploy --prod --dir=dist
  ```
  *(Or drag and drop the `dist/` folder at [app.netlify.com/drop](https://app.netlify.com/drop).)*
- **Cloudflare Pages:**
  Build command: `npm run build` · Output directory: `dist`
- **GitHub Pages:**
  Publish the contents of `dist/` to your `gh-pages` branch.
- **Self-Hosted Static Server / VPS / LAN:**
  ```bash
  npx serve dist -s -l 3000
  ```
- **Instant HTTPS for Phones, Camera/Mic Calls & Distant Friends:**
  Browsers block Camera/Mic (`getUserMedia`) and Screen Share on plain HTTP LAN IPs like `http://192.168.1.3:3000`. Run Cloudflare Tunnel alongside `npx serve`:
  ```bash
  cloudflared tunnel --url http://localhost:3000
  ```
  Share the generated `https://...trycloudflare.com` URL so Camera/Mic video calls, Screen Share, and 1-click Copy work on all devices anywhere in the world.
