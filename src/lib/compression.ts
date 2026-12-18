import { SignalEnvelope } from '../types/teleparty';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  await writer.write(copy);
  await writer.close();
  const buffer = await new Response(cs.readable).arrayBuffer();
  return new Uint8Array(buffer);
}

async function decompressDeflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  await writer.write(copy);
  await writer.close();
  const buffer = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buffer);
}

export async function encodeSignalToken(payload: SignalEnvelope): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await compressDeflateRaw(jsonBytes);
      return `TP1:${bytesToBase64Url(compressed)}`;
    } catch {
      // Fallback to uncompressed token
    }
  }
  return `TP0:${bytesToBase64Url(jsonBytes)}`;
}

export async function decodeSignalToken(rawInput: string): Promise<SignalEnvelope> {
  let token = rawInput.trim();

  // Support pasting a full invite URL containing #join=...
  const hashMatch = token.match(/#join=([^\s&]+)/);
  if (hashMatch?.[1]) {
    token = decodeURIComponent(hashMatch[1]);
  }

  let jsonText = '';
  if (token.startsWith('TP1:')) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser does not support compressed TP1 invite tokens.');
    }
    const bytes = base64UrlToBytes(token.slice(4));
    const decompressed = await decompressDeflateRaw(bytes);
    jsonText = new TextDecoder().decode(decompressed);
  } else if (token.startsWith('TP0:')) {
    const bytes = base64UrlToBytes(token.slice(4));
    jsonText = new TextDecoder().decode(bytes);
  } else {
    throw new Error('Invalid invite or return code format. Expected a TP1/TP0 token or invite link.');
  }

  const parsed = JSON.parse(jsonText) as SignalEnvelope;
  if (!parsed || parsed.v !== 1 || !parsed.sdp || (parsed.kind !== 'offer' && parsed.kind !== 'answer')) {
    throw new Error('Malformed WebRTC signaling payload.');
  }
  return parsed;
}
