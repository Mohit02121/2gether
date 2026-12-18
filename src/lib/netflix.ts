export interface NetflixWatchInfo {
  id: string;
  url: string;
}

export function extractNetflixWatchInfo(rawUrl: string): NetflixWatchInfo | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host !== 'netflix.com') return null;

    const parts = u.pathname.split('/').filter(Boolean);
    const watchIdx = parts.findIndex((p) => p === 'watch' || p === 'title');
    if (watchIdx !== -1 && parts[watchIdx + 1] && /^\d{4,12}$/.test(parts[watchIdx + 1])) {
      const id = parts[watchIdx + 1];
      return {
        id,
        url: `https://www.netflix.com/watch/${id}`,
      };
    }

    // Also support browse links with ?jbv=<id>
    const jbv = u.searchParams.get('jbv');
    if (jbv && /^\d{4,12}$/.test(jbv)) {
      return {
        id: jbv,
        url: `https://www.netflix.com/watch/${jbv}`,
      };
    }

    // Generic netflix.com URL fallback
    return {
      id: 'home',
      url: u.toString(),
    };
  } catch {
    return null;
  }
}
