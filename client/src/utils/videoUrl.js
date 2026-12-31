/**
 * Parse a YouTube URL (or 11-character video ID) into a canonical videoId.
 * Returns null if not a recognized YouTube URL.
 */
export function extractYouTubeId(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  // Direct 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }

  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
      return vParam;
    }

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (
      parts.length >= 2 &&
      (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v')
    ) {
      return /^[a-zA-Z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
    }
  }

  return null;
}

/**
 * Validate and classify a user-entered Watch Party URL.
 */
export function parseWatchUrl(input) {
  if (!input || typeof input !== 'string') {
    return { error: 'Please paste a YouTube or direct MP4 video link.' };
  }
  const trimmed = input.trim();

  const ytId = extractYouTubeId(trimmed);
  if (ytId) {
    return {
      type: 'youtube',
      videoId: ytId,
      url: `https://www.youtube.com/watch?v=${ytId}`,
      title: `YouTube Video (${ytId})`,
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: 'Enter a valid URL starting with https:// or a YouTube link.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Only http:// and https:// video links are supported.' };
  }

  const filename = parsed.pathname.split('/').filter(Boolean).pop() || '';
  const cleanTitle = decodeURIComponent(filename).replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');

  return {
    type: 'video',
    url: parsed.toString(),
    title: cleanTitle ? cleanTitle.slice(0, 60) : 'Direct Video Stream',
  };
}

/**
 * Format seconds as MM:SS or HH:MM:SS.
 */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
