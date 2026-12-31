export const STREAM_QUALITY_PRESETS = {
  saver: {
    id: 'saver',
    label: '480p 24fps',
    shortLabel: '480p',
    desc: 'Data Saver (~0.7 Mbps) — best for slow Wi-Fi / mobile',
    maxWidth: 854,
    maxHeight: 480,
    maxFramerate: 24,
    maxBitrate: 700_000,
    scaleResolutionDownBy: 1.5,
    degradationPreference: 'maintain-framerate',
  },
  smooth: {
    id: 'smooth',
    label: '720p 30fps',
    shortLabel: '720p',
    desc: 'Balanced (~1.5 Mbps) — smooth for movies & multiple viewers',
    maxWidth: 1280,
    maxHeight: 720,
    maxFramerate: 30,
    maxBitrate: 1_500_000,
    scaleResolutionDownBy: 1.0,
    degradationPreference: 'balanced',
  },
  hd30: {
    id: 'hd30',
    label: '1080p 30fps',
    shortLabel: '1080p',
    desc: 'Sharp HD (~2.8 Mbps) — great for movies & presentations',
    maxWidth: 1920,
    maxHeight: 1080,
    maxFramerate: 30,
    maxBitrate: 2_800_000,
    scaleResolutionDownBy: 1.0,
    degradationPreference: 'maintain-resolution',
  },
  gaming60: {
    id: 'gaming60',
    label: '1080p 60fps',
    shortLabel: '60fps',
    desc: 'Gaming (~4.2 Mbps) — requires strong upload speed',
    maxWidth: 1920,
    maxHeight: 1080,
    maxFramerate: 60,
    maxBitrate: 4_200_000,
    scaleResolutionDownBy: 1.0,
    degradationPreference: 'maintain-framerate',
  },
};

export const STREAM_QUALITY_LIST = [
  STREAM_QUALITY_PRESETS.saver,
  STREAM_QUALITY_PRESETS.smooth,
  STREAM_QUALITY_PRESETS.hd30,
  STREAM_QUALITY_PRESETS.gaming60,
];

export const DEFAULT_QUALITY_ID = 'smooth';
