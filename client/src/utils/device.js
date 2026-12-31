/**
 * Detect whether the current browser likely runs on a mobile / tablet device.
 */
export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    return true;
  }
  // iPadOS 13+ reports Macintosh with touch points
  if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) {
    return true;
  }
  return false;
}

/**
 * Detect whether native screen sharing (getDisplayMedia) is supported on this device/browser.
 * Note: Mobile browsers (iOS Safari, Android Chrome) generally do not support screen capture.
 */
export function supportsScreenShare() {
  if (typeof navigator === 'undefined') return false;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
    return false;
  }
  // Some mobile WebViews expose getDisplayMedia as a stub that always fails
  if (isMobileDevice()) {
    return false;
  }
  return true;
}

/**
 * Detect whether camera streaming (getUserMedia) is available.
 */
export function supportsCameraShare() {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

/**
 * Format byte count into a human-readable string (e.g. "12.4 MB").
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value >= 10 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}
