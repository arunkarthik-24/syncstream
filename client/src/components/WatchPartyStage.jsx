import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Film,
  Link2,
  Play,
  Upload,
  X,
  RefreshCw,
  Crown,
  Lock,
  Unlock,
  Maximize2,
  Minimize2,
  RectangleHorizontal,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { extractYouTubeId, parseWatchUrl, formatTime } from '../utils/videoUrl.js';
import { loadYouTubeApi } from '../utils/youtubeApi.js';
import { formatBytes } from '../utils/device.js';

const SAMPLE_MP4 =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';

const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB (safe under Cloudflare's 100 MB request cap)

function uploadChunkWithProgress(url, blob, onProgress, abortRef) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    abortRef.current = () => xhr.abort();
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded);
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          resolve({ ok: true });
        }
      } else {
        let message = `Upload failed (HTTP ${xhr.status}).`;
        try {
          const err = JSON.parse(xhr.responseText);
          if (err?.error) message = err.error;
        } catch {
          // ignore
        }
        reject(new Error(message));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading video.'));
    xhr.onabort = () => reject(new Error('Upload cancelled.'));
    xhr.send(blob);
  });
}

export default function WatchPartyStage({
  roomId,
  watchState,
  isHost,
  hostName,
  deafened,
  theaterMode,
  isFullscreen,
  onToggleTheater,
  onToggleFullscreen,
  onLoadVideo,
  onSyncAction,
  onToggleHostOnly,
  onRequestResync,
  onHostHeartbeat,
  onNotify,
}) {
  const [urlInput, setUrlInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [syncBadge, setSyncBadge] = useState('synced'); // 'synced' | 'syncing' | 'drift'
  const [videoError, setVideoError] = useState('');
  const [ytLoading, setYtLoading] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const isBufferingRef = useRef(false);

  // Upload state
  const [uploadState, setUploadState] = useState(null); // { fileName, loaded, total, percent, status }
  const fileInputRef = useRef(null);
  const uploadAbortRef = useRef(null);
  const uploadCancelledRef = useRef(false);
  const activeUploadIdRef = useRef(null);

  const htmlVideoRef = useRef(null);
  const ytContainerRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const ytReadyRef = useRef(false);
  const isApplyingRemoteRef = useRef(false);
  const remoteTimerRef = useRef(null);
  const lastYtTimeRef = useRef(0);
  const watchStateRef = useRef(watchState);
  watchStateRef.current = watchState;
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const onSyncActionRef = useRef(onSyncAction);
  onSyncActionRef.current = onSyncAction;

  const canControl = !watchState.hostOnly || isHost;
  const activeUrl = watchState.url || '';
  const activeType = watchState.type || null;
  const isUploadedVideo = activeUrl.startsWith('/api/uploads/');
  const ytVideoId = activeType === 'youtube' ? extractYouTubeId(activeUrl) : null;

  // Guard helper so applying a remote event never echoes back to Socket.io
  const markApplyingRemote = useCallback((durationMs = 700) => {
    isApplyingRemoteRef.current = true;
    setSyncBadge('syncing');
    if (remoteTimerRef.current) clearTimeout(remoteTimerRef.current);
    remoteTimerRef.current = setTimeout(() => {
      isApplyingRemoteRef.current = false;
      setSyncBadge('synced');
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (remoteTimerRef.current) clearTimeout(remoteTimerRef.current);
      if (uploadAbortRef.current) uploadAbortRef.current();
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
    };
  }, []);

  const getExpectedTime = useCallback((state) => {
    if (!state) return 0;
    const base = Number(state.currentTime) || 0;
    if (!state.playing || !state.serverTime) return base;
    const delta = Math.max(0, (Date.now() - state.serverTime) / 1000);
    return base + delta * (state.playbackRate || 1);
  }, []);

  // Apply watch state to HTML5 <video>
  const applyStateToHtmlVideo = useCallback(
    (state, forceSeek = false) => {
      const el = htmlVideoRef.current;
      if (!el || !state?.url || state.type !== 'video') return;

      const targetTime = getExpectedTime(state);
      const drift = Math.abs((el.currentTime || 0) - targetTime);

      markApplyingRemote(650);

      if (state.playbackRate && el.playbackRate !== state.playbackRate) {
        el.playbackRate = state.playbackRate;
      }

      if (forceSeek || drift > 1.5) {
        try {
          el.currentTime = targetTime;
        } catch {
          // wait for metadata
        }
      }

      if (state.playing) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    },
    [getExpectedTime, markApplyingRemote]
  );

  // Apply watch state to YouTube IFrame Player
  const applyStateToYouTube = useCallback(
    (state, forceSeek = false) => {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current || !state?.url || state.type !== 'youtube') return;

      const targetTime = getExpectedTime(state);
      let current = 0;
      try {
        current = player.getCurrentTime?.() || 0;
      } catch {
        current = 0;
      }
      const drift = Math.abs(current - targetTime);

      markApplyingRemote(850);

      try {
        if (state.playbackRate && player.setPlaybackRate) {
          player.setPlaybackRate(state.playbackRate);
        }
        if (forceSeek || drift > 1.6) {
          player.seekTo(targetTime, true);
          lastYtTimeRef.current = targetTime;
        }
        if (state.playing) {
          player.playVideo();
        } else {
          player.pauseVideo();
        }
      } catch {
        // ignore player transition errors
      }
    },
    [getExpectedTime, markApplyingRemote]
  );

  // Clear stale video errors when switching to a new URL
  useEffect(() => {
    setVideoError('');
  }, [activeUrl]);

  // Mute / deafen handling for HTML5 video & YouTube
  useEffect(() => {
    if (htmlVideoRef.current) {
      htmlVideoRef.current.muted = deafened;
    }
    if (ytPlayerRef.current && ytReadyRef.current) {
      try {
        if (deafened) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      } catch {
        // ignore
      }
    }
  }, [deafened]);

  // Destroy & recreate YouTube Player when switching videos
  useEffect(() => {
    if (activeType !== 'youtube' || !ytVideoId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
      return;
    }

    let cancelled = false;
    setVideoError('');
    setYtLoading(true);

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !ytContainerRef.current) return;

        if (ytPlayerRef.current && ytReadyRef.current) {
          markApplyingRemote(900);
          ytPlayerRef.current.loadVideoById({
            videoId: ytVideoId,
            startSeconds: Math.max(0, getExpectedTime(watchStateRef.current)),
          });
          if (!watchStateRef.current.playing) {
            setTimeout(() => {
              try {
                ytPlayerRef.current?.pauseVideo();
              } catch {
                // ignore
              }
            }, 300);
          }
          setYtLoading(false);
          return;
        }

        ytContainerRef.current.innerHTML = '';
        const mount = document.createElement('div');
        mount.style.width = '100%';
        mount.style.height = '100%';
        ytContainerRef.current.appendChild(mount);

        ytPlayerRef.current = new YT.Player(mount, {
          videoId: ytVideoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: watchStateRef.current.playing ? 1 : 0,
            start: Math.floor(Math.max(0, getExpectedTime(watchStateRef.current))),
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              setYtLoading(false);
              if (deafenedRef.current) e.target.mute();
              applyStateToYouTube(watchStateRef.current, true);
            },
            onStateChange: (e) => {
              if (isApplyingRemoteRef.current) return;
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;

              const time = e.target.getCurrentTime?.() || 0;
              lastYtTimeRef.current = time;

              if (watchStateRef.current.hostOnly && !isHostRef.current) {
                if (e.data === YTState.PLAYING || e.data === YTState.PAUSED) {
                  applyStateToYouTube(watchStateRef.current, true);
                }
                return;
              }

              if (e.data === YTState.PLAYING) {
                onSyncActionRef.current('play', time);
              } else if (e.data === YTState.PAUSED) {
                onSyncActionRef.current('pause', time);
              }
            },
            onPlaybackRateChange: (e) => {
              if (isApplyingRemoteRef.current) return;
              if (watchStateRef.current.hostOnly && !isHostRef.current) return;
              const time = e.target.getCurrentTime?.() || 0;
              onSyncActionRef.current('rate', time, e.data);
            },
            onError: () => {
              setYtLoading(false);
              setVideoError('This YouTube video cannot be embedded or failed to load.');
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setYtLoading(false);
          setVideoError('Could not load the YouTube IFrame API. Check your internet connection.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeType, ytVideoId]); // eslint-disable-line react-hooks/exhaustive-deps

  // React to incoming remote sync updates (versioned by syncNonce)
  useEffect(() => {
    if (!watchState.syncNonce) return;
    const force =
      watchState.lastAction === 'seek' ||
      watchState.lastAction === 'resync' ||
      watchState.lastAction === 'reject';

    // For heartbeats, only correct if drift exceeds threshold AND viewer is not buffering
    // (re-seeking while buffering empties the buffer and causes an endless stutter loop!)
    if (watchState.lastAction === 'heartbeat') {
      const targetTime = getExpectedTime(watchState);
      if (activeType === 'video' && htmlVideoRef.current) {
        const el = htmlVideoRef.current;
        if (isBufferingRef.current || el.readyState < 3 || el.seeking) return;
        const drift = Math.abs((el.currentTime || 0) - targetTime);
        if (drift <= 3.5 && !el.paused === watchState.playing) return;
      } else if (activeType === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
        try {
          const cur = ytPlayerRef.current.getCurrentTime?.() || 0;
          const st = ytPlayerRef.current.getPlayerState?.();
          if (st === window.YT?.PlayerState?.BUFFERING) return;
          const isPlaying = st === window.YT?.PlayerState?.PLAYING;
          if (Math.abs(cur - targetTime) <= 3.5 && isPlaying === watchState.playing) return;
        } catch {
          return;
        }
      }
    }

    if (activeType === 'video') {
      applyStateToHtmlVideo(watchState, force);
    } else if (activeType === 'youtube') {
      applyStateToYouTube(watchState, force);
    }
  }, [watchState.syncNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // YouTube seek detection poll
  useEffect(() => {
    if (activeType !== 'youtube') return;
    const id = setInterval(() => {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current || isApplyingRemoteRef.current) return;
      try {
        const current = player.getCurrentTime?.() || 0;
        const prev = lastYtTimeRef.current;
        const diff = Math.abs(current - prev);
        const state = player.getPlayerState?.();
        const isPlaying = state === window.YT?.PlayerState?.PLAYING;

        if (diff > 2.2 && (canControl || isHost)) {
          if (isPlaying || diff > 1.2) {
            onSyncAction('seek', current);
          }
        }
        lastYtTimeRef.current = current;
      } catch {
        // ignore
      }
    }, 600);

    return () => clearInterval(id);
  }, [activeType, canControl, isHost, onSyncAction]);

  // Host periodic heartbeat every 4 seconds to keep all viewers tightly synced
  useEffect(() => {
    if (!isHost || !activeUrl) return;
    const id = setInterval(() => {
      try {
        if (activeType === 'video' && htmlVideoRef.current) {
          onHostHeartbeat(htmlVideoRef.current.currentTime || 0, !htmlVideoRef.current.paused);
        } else if (activeType === 'youtube' && ytPlayerRef.current && ytReadyRef.current) {
          const t = ytPlayerRef.current.getCurrentTime?.() || 0;
          const st = ytPlayerRef.current.getPlayerState?.();
          onHostHeartbeat(t, st === window.YT?.PlayerState?.PLAYING);
        }
      } catch {
        // ignore
      }
    }, 4000);
    return () => clearInterval(id);
  }, [isHost, activeUrl, activeType, onHostHeartbeat]);

  const handleLoadSubmit = (e) => {
    e.preventDefault();
    const parsed = parseWatchUrl(urlInput);
    if (parsed.error) {
      setInputError(parsed.error);
      return;
    }
    setInputError('');
    setVideoError('');
    onLoadVideo(parsed);
    setUrlInput('');
  };

  const handleLoadSample = () => {
    setInputError('');
    setVideoError('');
    onLoadVideo({
      type: 'video',
      url: SAMPLE_MP4,
      title: 'Big Buck Bunny (Sample MP4)',
    });
  };

  const handleCancelUpload = () => {
    uploadCancelledRef.current = true;
    uploadAbortRef.current?.();
    const id = activeUploadIdRef.current;
    if (id) {
      fetch(`/api/uploads/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
      activeUploadIdRef.current = null;
    }
    setUploadState(null);
  };

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow selecting same file again
    if (!file) return;

    if (!canControl) {
      setInputError('Only the host can upload a video right now.');
      return;
    }

    setInputError('');
    setVideoError('');
    uploadCancelledRef.current = false;

    setUploadState({
      fileName: file.name,
      loaded: 0,
      total: file.size,
      percent: 0,
      status: 'Preparing upload...',
    });

    let uploadId = null;
    try {
      const initRes = await fetch('/api/uploads/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type || 'video/mp4',
          roomId,
        }),
      });

      const initData = await initRes.json().catch(() => ({}));
      if (!initRes.ok) {
        throw new Error(initData?.error || 'Could not start video upload.');
      }

      uploadId = initData.uploadId;
      activeUploadIdRef.current = uploadId;
      const chunkSize = initData.chunkSize || DEFAULT_CHUNK_SIZE;

      let offset = 0;
      while (offset < file.size) {
        if (uploadCancelledRef.current) throw new Error('Upload cancelled.');
        const end = Math.min(offset + chunkSize, file.size);
        const chunk = file.slice(offset, end);

        const baseLoaded = offset;
        await uploadChunkWithProgress(
          `/api/uploads/${encodeURIComponent(uploadId)}/chunk?offset=${offset}`,
          chunk,
          (chunkLoaded) => {
            const loaded = Math.min(file.size, baseLoaded + chunkLoaded);
            const percent = Math.round((loaded / file.size) * 100);
            setUploadState({
              fileName: file.name,
              loaded,
              total: file.size,
              percent,
              status: 'Uploading...',
            });
          },
          uploadAbortRef
        );

        offset = end;
      }

      setUploadState({
        fileName: file.name,
        loaded: file.size,
        total: file.size,
        percent: 100,
        status: 'Processing...',
      });

      const completeRes = await fetch(`/api/uploads/${encodeURIComponent(uploadId)}/complete`, {
        method: 'POST',
      });
      const completeData = await completeRes.json().catch(() => ({}));
      if (!completeRes.ok) {
        throw new Error(completeData?.error || 'Failed to finalize uploaded video.');
      }

      activeUploadIdRef.current = null;
      uploadAbortRef.current = null;
      setUploadState(null);

      onLoadVideo({
        type: 'video',
        url: completeData.url,
        title: completeData.title || file.name,
      });
      onNotify?.(`Uploaded "${completeData.title || file.name}" for everyone!`, 'success', 3000);
    } catch (err) {
      if (uploadId) {
        fetch(`/api/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE' }).catch(() => {});
      }
      activeUploadIdRef.current = null;
      uploadAbortRef.current = null;
      setUploadState(null);

      if (!uploadCancelledRef.current) {
        setInputError(err?.message || 'Video upload failed.');
      }
    }
  };

  // HTML5 video handlers
  const handleHtmlPlay = () => {
    if (isApplyingRemoteRef.current || !htmlVideoRef.current) return;
    if (!canControl) {
      applyStateToHtmlVideo(watchStateRef.current, true);
      return;
    }
    onSyncAction('play', htmlVideoRef.current.currentTime);
  };

  const handleHtmlPause = () => {
    if (isApplyingRemoteRef.current || !htmlVideoRef.current) return;
    if (!canControl) {
      applyStateToHtmlVideo(watchStateRef.current, true);
      return;
    }
    onSyncAction('pause', htmlVideoRef.current.currentTime);
  };

  const handleHtmlSeeked = () => {
    if (isApplyingRemoteRef.current || !htmlVideoRef.current) return;
    if (!canControl) {
      applyStateToHtmlVideo(watchStateRef.current, true);
      return;
    }
    onSyncAction('seek', htmlVideoRef.current.currentTime);
  };

  const handleHtmlRateChange = () => {
    if (isApplyingRemoteRef.current || !htmlVideoRef.current) return;
    if (!canControl) return;
    onSyncAction('rate', htmlVideoRef.current.currentTime, htmlVideoRef.current.playbackRate);
  };

  const isUploading = Boolean(uploadState);

  return (
    <div className="flex h-full w-full flex-col gap-2.5 sm:gap-3">
      {/* Hidden file picker for video uploads */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.m4v,.ogg,.ogv,.mkv"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Top URL, Upload & Sync Control Bar */}
      <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.06] bg-[#2b2d31] p-2.5 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
          <form onSubmit={handleLoadSubmit} className="flex min-w-0 flex-1 items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-[#1e1f22] px-3 py-2 focus-within:ring-2 focus-within:ring-[#5865f2]/50">
              <Link2 className="h-4 w-4 shrink-0 text-[#949ba4]" />
              <input
                type="text"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (inputError) setInputError('');
                }}
                placeholder={
                  canControl
                    ? 'Paste YouTube or .mp4 URL...'
                    : 'Host-only control is enabled'
                }
                disabled={!canControl}
                className="min-w-0 flex-1 bg-transparent text-sm text-[#f2f3f5] placeholder-[#6d6f78] outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
            <button
              type="submit"
              disabled={!canControl || !urlInput.trim()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#5865f2] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#4752c4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Load
            </button>
          </form>

          {/* Upload Video Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!canControl || isUploading}
            title="Upload a video file from your device or phone to watch together"
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#23a559] px-3.5 py-2 text-xs font-semibold text-white shadow shadow-[#23a559]/20 transition hover:bg-[#1e8e4c] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isUploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            <span>Upload</span>
          </button>
        </div>

        {/* Sync Status & Host Controls */}
        <div className="flex items-center justify-between gap-2 lg:justify-end">
          <div
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
              syncBadge === 'syncing'
                ? 'bg-[#5865f2]/20 text-[#9aa3ff]'
                : syncBadge === 'drift'
                ? 'bg-[#f0b232]/20 text-[#f0b232]'
                : 'bg-[#23a559]/15 text-[#57f287]'
            }`}
            title={`Host: ${hostName || 'Room Host'}`}
          >
            {syncBadge === 'syncing' ? (
              <RefreshCw className="h-3 w-3 animate-spin" />
            ) : syncBadge === 'drift' ? (
              <AlertTriangle className="h-3 w-3" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            <span>
              {syncBadge === 'syncing'
                ? 'Syncing...'
                : watchState.updatedByName
                ? 'Synced'
                : 'Ready'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {activeUrl && (
              <button
                type="button"
                onClick={onRequestResync}
                title="Resync playback with room"
                className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1e1f22] px-2.5 py-1.5 text-[11px] font-semibold text-[#dbdee1] transition hover:bg-[#3f4147] hover:text-white"
              >
                <RefreshCw className="h-3 w-3" />
                <span className="hidden xl:inline">Resync</span>
              </button>
            )}

            {isHost ? (
              <button
                type="button"
                onClick={() => onToggleHostOnly(!watchState.hostOnly)}
                title={
                  watchState.hostOnly
                    ? 'Host-only mode ON — Click to allow everyone'
                    : 'Everyone can control — Click for host-only'
                }
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                  watchState.hostOnly
                    ? 'border-[#f0b232]/40 bg-[#f0b232]/15 text-[#f0b232]'
                    : 'border-white/[0.08] bg-[#1e1f22] text-[#b5bac1] hover:text-white'
                }`}
              >
                {watchState.hostOnly ? (
                  <Lock className="h-3 w-3" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
                <span className="hidden xl:inline">
                  {watchState.hostOnly ? 'Host Only' : 'Open'}
                </span>
              </button>
            ) : (
              watchState.hostOnly && (
                <span className="flex items-center gap-1 rounded-lg bg-[#f0b232]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#f0b232]">
                  <Crown className="h-3 w-3" />
                  Host Control
                </span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Upload Progress Banner */}
      {uploadState && (
        <div className="rounded-xl border border-[#5865f2]/40 bg-[#2b2d31] px-3.5 py-2.5 shadow-lg">
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#5865f2]" />
              <span className="truncate font-semibold text-white">{uploadState.fileName}</span>
              <span className="hidden shrink-0 text-[#949ba4] sm:inline">
                ({formatBytes(uploadState.loaded)} / {formatBytes(uploadState.total)})
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="font-mono font-semibold text-[#9aa3ff]">
                {uploadState.percent}%
              </span>
              <button
                type="button"
                onClick={handleCancelUpload}
                className="rounded p-0.5 text-[#949ba4] transition hover:bg-white/10 hover:text-white"
                title="Cancel upload"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1e1f22]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#5865f2] to-[#23a559] transition-all duration-150"
              style={{ width: `${uploadState.percent}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-[#949ba4]">
            {uploadState.status} • Sent in 5 MB chunks (Cloudflare Tunnel compatible)
          </p>
        </div>
      )}

      {inputError && (
        <div className="rounded-xl border border-[#da373c]/40 bg-[#da373c]/15 px-3.5 py-2 text-xs text-[#ffb4b6]">
          {inputError}
        </div>
      )}

      {/* Video Player Stage */}
      <div className="group relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-black shadow-2xl">
        {!activeUrl ? (
          <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#1e1f22] p-6 text-center">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(35,165,89,0.1)_0%,transparent_65%)]" />
            <div className="relative z-10 flex max-w-md flex-col items-center">
              <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#2b2d31] shadow-xl">
                <Film className="h-8 w-8 text-[#23a559]" />
              </div>
              <h2 className="text-xl font-bold text-white">Start a Watch Party</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#949ba4]">
                Upload a video file from your phone or PC, or paste any YouTube / MP4 link above.
                Play, pause, and seek stay synced in real time for everyone!
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!canControl || isUploading}
                  className="flex items-center gap-2 rounded-xl bg-[#23a559] px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-[#23a559]/25 transition hover:bg-[#1e8e4c] active:scale-95 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  Upload Video File
                </button>

                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={!canControl}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#2b2d31] px-4 py-2.5 text-sm font-semibold text-[#f2f3f5] transition hover:bg-[#3f4147] active:scale-95 disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4 text-[#f0b232]" />
                  Sample MP4
                </button>
              </div>

              <p className="mt-4 text-[11px] text-[#6d6f78]">
                Supports MP4, WebM, MOV, M4V, OGG, MKV (MP4/H.264 works best on mobile &amp; desktop)
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Video viewport */}
            <div className="relative min-h-0 flex-1 bg-black">
              {activeType === 'youtube' ? (
                <>
                  <div ref={ytContainerRef} className="h-full w-full" />
                  {ytLoading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#1e1f22]">
                      <Loader2 className="h-8 w-8 animate-spin text-[#5865f2]" />
                      <span className="text-xs text-[#949ba4]">Loading YouTube player...</span>
                    </div>
                  )}
                </>
              ) : (
                <video
                  ref={htmlVideoRef}
                  src={activeUrl}
                  controls={canControl}
                  playsInline
                  preload="auto"
                  muted={deafened}
                  onLoadedMetadata={() => applyStateToHtmlVideo(watchStateRef.current, true)}
                  onWaiting={() => {
                    isBufferingRef.current = true;
                    setIsBuffering(true);
                  }}
                  onCanPlay={() => {
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                  }}
                  onPlaying={() => {
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                  }}
                  onPlay={handleHtmlPlay}
                  onPause={handleHtmlPause}
                  onSeeked={handleHtmlSeeked}
                  onRateChange={handleHtmlRateChange}
                  onError={() => {
                    isBufferingRef.current = false;
                    setIsBuffering(false);
                    setVideoError(
                      isUploadedVideo
                        ? 'Your browser could not decode this video format. Convert to MP4 (H.264/AAC) for universal desktop & mobile playback.'
                        : 'Unable to play this video URL. Make sure it is a direct MP4/WebM link that allows playback.'
                    );
                  }}
                  className="h-full w-full object-contain"
                />
              )}

              {isBuffering && !videoError && activeType === 'video' && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/30 backdrop-blur-[1px]">
                  <Loader2 className="h-8 w-8 animate-spin text-white drop-shadow" />
                  <span className="rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white">
                    Buffering...
                  </span>
                </div>
              )}

              {videoError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center backdrop-blur-sm">
                  <AlertTriangle className="mb-3 h-8 w-8 text-[#f0b232]" />
                  <p className="max-w-sm text-sm text-[#f2f3f5]">{videoError}</p>
                </div>
              )}
            </div>

            {/* Subtle footer status strip with Theater & Fullscreen */}
            <div className="flex shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#1e1f22] px-3 py-1.5 text-[11px] text-[#949ba4]">
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 rounded bg-[#5865f2]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#9aa3ff]">
                  {activeType === 'youtube' ? 'YouTube' : isUploadedVideo ? 'Uploaded' : 'MP4'}
                </span>
                <span className="truncate font-medium text-[#dbdee1]">
                  {watchState.title || activeUrl}
                </span>
                {watchState.updatedByName && (
                  <span className="hidden shrink-0 text-[#6d6f78] md:inline">
                    • Last synced by {watchState.updatedByName} at{' '}
                    {formatTime(watchState.currentTime)}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleTheater}
                  title={theaterMode ? 'Exit Theater Mode' : 'Theater Mode'}
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                    theaterMode
                      ? 'bg-[#5865f2] text-white'
                      : 'text-[#b5bac1] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <RectangleHorizontal className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#b5bac1] transition hover:bg-white/10 hover:text-white"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
