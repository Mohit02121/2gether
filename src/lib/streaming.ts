export type StreamingPlatform = 'netflix' | 'prime' | 'hotstar';

export interface StreamingWatchInfo {
  platform: StreamingPlatform;
  label: string;
  shortLabel: string;
  accentColor: string;
  homeUrl: string;
  id: string;
  url: string;
}

export const STREAMING_PLATFORM_META: Record<
  StreamingPlatform,
  { label: string; shortLabel: string; accentColor: string; homeUrl: string }
> = {
  netflix: {
    label: 'Netflix Watch Party',
    shortLabel: 'Netflix',
    accentColor: '#E50914',
    homeUrl: 'https://www.netflix.com',
  },
  prime: {
    label: 'Amazon Prime Video Party',
    shortLabel: 'Prime Video',
    accentColor: '#00A8E1',
    homeUrl: 'https://www.primevideo.com',
  },
  hotstar: {
    label: 'Hotstar Watch Party',
    shortLabel: 'Hotstar',
    accentColor: '#1F80E0',
    homeUrl: 'https://www.hotstar.com',
  },
};

export function isStreamingMode(mode: string): mode is StreamingPlatform {
  return mode === 'netflix' || mode === 'prime' || mode === 'hotstar';
}

export function extractStreamingWatchInfo(rawUrl: string): StreamingWatchInfo | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const parts = u.pathname.split('/').filter(Boolean);

    // 1. Netflix
    if (host === 'netflix.com') {
      const watchIdx = parts.findIndex((p) => p === 'watch' || p === 'title');
      if (watchIdx !== -1 && parts[watchIdx + 1] && /^\d{4,12}$/.test(parts[watchIdx + 1])) {
        const id = parts[watchIdx + 1];
        return {
          platform: 'netflix',
          ...STREAMING_PLATFORM_META.netflix,
          id,
          url: `https://www.netflix.com/watch/${id}`,
        };
      }
      const jbv = u.searchParams.get('jbv');
      if (jbv && /^\d{4,12}$/.test(jbv)) {
        return {
          platform: 'netflix',
          ...STREAMING_PLATFORM_META.netflix,
          id: jbv,
          url: `https://www.netflix.com/watch/${jbv}`,
        };
      }
      return {
        platform: 'netflix',
        ...STREAMING_PLATFORM_META.netflix,
        id: 'home',
        url: u.toString(),
      };
    }

    // 2. Amazon Prime Video (primevideo.com or amazon.*/gp/video/*)
    const isAmazonDomain =
      host === 'primevideo.com' ||
      host.endsWith('.primevideo.com') ||
      (host.includes('amazon.') && u.pathname.toLowerCase().includes('/video'));
    if (isAmazonDomain) {
      const detailIdx = parts.findIndex((p) => p.toLowerCase() === 'detail');
      const id =
        detailIdx !== -1 && parts[detailIdx + 1]
          ? parts[detailIdx + 1]
          : parts.find((p) => /^[A-Z0-9]{10}$/i.test(p)) || 'home';
      return {
        platform: 'prime',
        ...STREAMING_PLATFORM_META.prime,
        id,
        url: u.toString(),
      };
    }

    // 3. Hotstar / JioHotstar
    if (
      host === 'hotstar.com' ||
      host.endsWith('.hotstar.com') ||
      host === 'jiohotstar.com' ||
      host.endsWith('.jiohotstar.com')
    ) {
      const lastSegment = parts[parts.length - 1] || 'home';
      const id = /^\d{6,14}$/.test(lastSegment) ? lastSegment : lastSegment || 'home';
      return {
        platform: 'hotstar',
        ...STREAMING_PLATFORM_META.hotstar,
        id,
        url: u.toString(),
      };
    }

    return null;
  } catch {
    return null;
  }
}
