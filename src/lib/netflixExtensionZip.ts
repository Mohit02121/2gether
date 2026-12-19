import manifestJson from '../../netflix-extension/manifest.json?raw';
import backgroundJs from '../../netflix-extension/background.js?raw';
import popupHtml from '../../netflix-extension/popup.html?raw';
import popupJs from '../../netflix-extension/popup.js?raw';
import contentTelepartyJs from '../../netflix-extension/content-teleparty.js?raw';
import contentNetflixIsolatedJs from '../../netflix-extension/content-netflix-isolated.js?raw';
import contentNetflixMainJs from '../../netflix-extension/content-netflix-main.js?raw';
import readmeTxt from '../../netflix-extension/README.txt?raw';

// Client-side ZIP builder (PKZIP Store method 0 + CRC32) for the Netflix Sync Bridge browser extension.
// Zero external dependencies required.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(files: Array<{ name: string; content: string | Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const dataBytes = typeof file.content === 'string' ? enc.encode(file.content) : file.content;
    const crc = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localChunks.push(lh, dataBytes);

    // Central directory header (46 bytes + name)
    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    centralChunks.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localChunks, ...centralChunks, eocd] as BlobPart[], {
    type: 'application/zip',
  });
}

export async function downloadCowatchExtensionZip(): Promise<void> {
  const folder = 'cowatch-extension';
  const entries: Array<{ name: string; content: string | Uint8Array }> = [
    { name: `${folder}/manifest.json`, content: manifestJson },
    { name: `${folder}/background.js`, content: backgroundJs },
    { name: `${folder}/popup.html`, content: popupHtml },
    { name: `${folder}/popup.js`, content: popupJs },
    { name: `${folder}/content-teleparty.js`, content: contentTelepartyJs },
    { name: `${folder}/content-netflix-isolated.js`, content: contentNetflixIsolatedJs },
    { name: `${folder}/content-netflix-main.js`, content: contentNetflixMainJs },
    { name: `${folder}/README.txt`, content: readmeTxt },
  ];

  try {
    const resp = await fetch('/assets/aistudio/cowatch_icon_fbd6f390.png');
    if (resp.ok) {
      const buf = new Uint8Array(await resp.arrayBuffer());
      entries.push({ name: `${folder}/icon.png`, content: buf });
    }
  } catch {
    // ignore icon fetch errors in restricted offline previews
  }

  const blob = buildZipBlob(entries);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'cowatch-extension.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadNetflixExtensionZip(): void {
  void downloadCowatchExtensionZip();
}
