"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  LoaderCircle,
  RefreshCw,
  SkipForward,
} from "lucide-react";
import type Hls from "hls.js";
import type { Episode, Media } from "@/types/media";
import { api } from "@/lib/client-api";
import { clockLabel } from "@/lib/media";
import { startPlaybackRecovery } from "@/lib/playback-recovery";
import { bufferedEndAt, restartBuffering } from "@/lib/playback-buffer";
import { startLivePlayback } from "@/lib/live-playback";
import { useOptionalLibrary } from "./library-context";
import { shareUrl } from "@/lib/share";
import { TogetherControls } from "./together-controls";
import type { Together } from "./use-together";
import { FloatingButton } from "./floating-button";
import { isFloating } from "@/lib/picture-in-picture";
import { ShareButton } from "./share-button";
import { remoteKey } from "@/lib/remote";
import { DropdownSelect } from "./dropdown-select";

type FullscreenVideo = HTMLVideoElement & {
  webkitSupportsFullscreen?: boolean;
  webkitEnterFullscreen?: () => void;
};

export function Player({
  media,
  episode,
  onNext,
  room,
}: {
  room?: Together;
  media: Media;
  episode?: Episode;
  onNext?: () => void;
}) {
  const video = useRef<FullscreenVideo>(null),
    frame = useRef<HTMLDivElement>(null),
    hlsRef = useRef<Hls | null>(null);
  const library = useOptionalLibrary();
  const { saveProgress, preferences, setPreferences } = library ?? {};
  const [playing, setPlaying] = useState(false),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [recoveryAttempt, setRecoveryAttempt] = useState(0),
    [recovering, setRecovering] = useState(false);
  const wantsPlayback = useRef(!room?.sync),
    reloading = useRef(true),
    playbackFailed = useRef(false);
  const bufferRestartPosition = useRef<number | undefined>(undefined);
  const vodPlayback = useRef<ReturnType<typeof startPlaybackRecovery> | null>(
    null,
  );
  const livePlayback = useRef<ReturnType<typeof startLivePlayback> | null>(
    null,
  );
  const liveConnection = useRef(0);
  const [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0),
    [volume, setVolume] = useState(preferences?.volume ?? 1),
    [fullscreen, setFullscreen] = useState(false),
    [expanded, setExpanded] = useState(false);
  const [levels, setLevels] = useState<{ height: number; index: number }[]>([]),
    [quality, setQuality] = useState(-1);
  const [controlsVisible, setControlsVisible] = useState(true);
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const revealOnlyTouch = useRef(false);
  const immersive = fullscreen || expanded;
  const canHideControls = immersive && playing && !busy && !error;
  const controlsHidden = canHideControls && !controlsVisible;
  const revealControls = useCallback(() => {
    clearTimeout(controlsTimer.current);
    setControlsVisible(true);
    if (!canHideControls) return;
    const hideWhenIdle = () => {
      const controls = frame.current?.querySelector(".player-controls");
      // Keep slider dragging and open quality menus usable. Focus alone can
      // linger after a keyboard action, so it must not prevent the idle timeout.
      if (
        controls?.querySelector(':active, [aria-expanded="true"], dialog[open]')
      ) {
        controlsTimer.current = setTimeout(hideWhenIdle, 3000);
        return;
      }
      if (controls?.contains(document.activeElement)) {
        // Keep shortcuts on the player instead of an invisible button/slider.
        frame.current?.focus({ preventScroll: true });
        clearTimeout(controlsTimer.current);
      }
      setControlsVisible(false);
    };
    controlsTimer.current = setTimeout(hideWhenIdle, 3000);
  }, [canHideControls]);
  useEffect(() => {
    revealControls();
    return () => clearTimeout(controlsTimer.current);
  }, [revealControls]);
  const live = media.kind === "channel",
    url = episode?.streamUrl || media.streamUrl;
  const sync = room?.sync;
  const access = room?.access ?? "ready";
  const needsApproval =
    access === "required" || access === "starting" || access === "retry";
  const preparingGuest = access === "preparing" && sync?.guest;
  const nextRef = useRef(onNext);
  nextRef.current = onNext;
  const canAdvance = !!onNext;
  useEffect(() => {
    const v = video.current;
    if (!sync || !v || live || !url) return;
    const hash = sync.guest
      ? ""
      : new URL(shareUrl(location.origin, media, episode)).hash;
    return sync.attach(
      v,
      hash,
      canAdvance ? () => nextRef.current?.() : undefined,
    );
  }, [
    sync,
    url,
    live,
    canAdvance,
    media.title,
    episode?.title,
    episode?.season,
    episode?.number,
  ]);
  const saved = library?.progress[media.id],
    initial = useRef(
      saved &&
        (!episode || saved.episodeId === episode.id) &&
        saved.position < saved.duration * 0.95
        ? saved.position
        : 0,
    );
  const lastSaved = useRef(0),
    startApplied = useRef(false);
  const save = useCallback(
    (v = video.current) => {
      if (
        v &&
        !live &&
        Number.isFinite(v.duration) &&
        v.duration > 0 &&
        !v.seeking &&
        startApplied.current
      )
        saveProgress?.({
          mediaId: media.id,
          episodeId: episode?.id,
          position: v.currentTime,
          duration: v.duration,
          updatedAt: Date.now(),
        });
    },
    [live, media.id, episode?.id, saveProgress],
  );
  useEffect(() => {
    const v = video.current;
    if (!v || !url) return;
    let cancelled = false;
    liveConnection.current++;
    bufferRestartPosition.current = undefined;
    reloading.current = true;
    setBusy(true);
    setError("");
    startApplied.current = false;
    setLevels([]);
    setQuality(-1);
    const start = () => {
      // Keep a real play gesture available even when the phone won't preload.
      if (!cancelled && sync?.guest && !wantsPlayback.current) setBusy(false);
      if (!cancelled && wantsPlayback.current)
        void v.play().catch(() => {
          if (!cancelled && v.paused && !v.error) {
            wantsPlayback.current = false;
            reloading.current = false;
            setPlaying(false);
            setBusy(false);
            setRecovering(false);
          }
        });
    };
    void api<{ url: string; hls: boolean }>("play", { url })
      .then(async (result) => {
        if (cancelled) return;
        const startNative = () => {
          if (live || !sync?.deferNativeSource(result.url)) v.src = result.url;
          if (!live) start();
        };
        if (result.hls || live) {
          const { default: HlsClass } = await import("hls.js");
          if (cancelled) return;
          if (HlsClass.isSupported()) {
            const hls = new HlsClass({
              enableWorker: true,
              maxBufferLength: 30,
              backBufferLength: 30,
              ...(live && { lowLatencyMode: false, liveSyncDurationCount: 3 }),
            });
            hlsRef.current = hls;
            hls.on(HlsClass.Events.MANIFEST_PARSED, () => {
              setLevels(
                hls.levels.map((level, index) => ({
                  height: level.height,
                  index,
                })),
              );
              if (!live) start();
            });
            hls.on(HlsClass.Events.ERROR, (_, data) => {
              if (data.fatal && !cancelled) {
                if (
                  live &&
                  [
                    HlsClass.ErrorTypes.NETWORK_ERROR,
                    HlsClass.ErrorTypes.MEDIA_ERROR,
                  ].includes(data.type) &&
                  data.details !==
                    HlsClass.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR
                ) {
                  livePlayback.current?.interrupt(
                    data.type === HlsClass.ErrorTypes.MEDIA_ERROR
                      ? "media"
                      : "network",
                  );
                  return;
                }
                if (
                  !live &&
                  [
                    HlsClass.ErrorTypes.NETWORK_ERROR,
                    HlsClass.ErrorTypes.MEDIA_ERROR,
                  ].includes(data.type)
                ) {
                  const stillPlaying =
                    !v.paused &&
                    v.readyState >= 3 &&
                    bufferedEndAt(v.buffered, v.currentTime) - v.currentTime >
                      0.1;
                  reloading.current = wantsPlayback.current && !stillPlaying;
                  setBusy(reloading.current);
                  return;
                }
                playbackFailed.current = true;
                setError(
                  data.type === HlsClass.ErrorTypes.MEDIA_ERROR
                    ? "Este formato de áudio ou vídeo não é compatível com o navegador. Tente outra versão do conteúdo."
                    : "Não foi possível reproduzir este stream. Ele pode estar offline ou indisponível no provedor.",
                );
                setBusy(false);
                hls.destroy();
              }
            });
            hls.loadSource(result.url);
            hls.attachMedia(v);
          } else if (v.canPlayType("application/vnd.apple.mpegurl")) {
            startNative();
          } else {
            playbackFailed.current = true;
            setError("Este navegador não suporta a reprodução deste stream.");
            setBusy(false);
          }
        } else {
          startNative();
        }
      })
      .catch((e) => {
        if (!cancelled) {
          playbackFailed.current = true;
          setError(e.message);
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
      save(v);
      if (!live && startApplied.current && Number.isFinite(v.currentTime))
        initial.current = v.currentTime;
      startApplied.current = false;
      reloading.current = true;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [url, live, attempt, recoveryAttempt, save]);
  useEffect(() => {
    const v = video.current;
    if (!v || !url || !live) return;
    let cancelled = false;
    const controller = startLivePlayback({
      snapshot: () => ({
        active:
          wantsPlayback.current &&
          !playbackFailed.current &&
          navigator.onLine &&
          (document.visibilityState === "visible" || isFloating(v)),
        paused: v.paused,
        seeking: v.seeking,
        ready: v.readyState >= 3 && !v.error,
        position: v.currentTime,
        bufferedEnd: bufferedEndAt(v.buffered, v.currentTime),
        segmentDuration:
          hlsRef.current?.latestLevelDetails?.targetduration ?? 6,
        connection: liveConnection.current,
      }),
      play: () => {
        const connection = liveConnection.current;
        void v.play().catch((error: unknown) => {
          if (
            cancelled ||
            connection !== liveConnection.current ||
            !wantsPlayback.current
          )
            return;
          if (
            error instanceof DOMException &&
            error.name === "NotAllowedError"
          ) {
            wantsPlayback.current = false;
            reloading.current = false;
            setPlaying(false);
            setBusy(false);
            setRecovering(false);
          }
          // Abort/decode failures remain subject to the bounded live watchdog.
        });
      },
      buffering: (isRecovery) => {
        reloading.current = true;
        setRecovering(isRecovery);
        setBusy(true);
        v.pause();
        setPlaying(false);
      },
      refill: () => {
        bufferRestartPosition.current = v.currentTime;
        restartBuffering(v, hlsRef.current);
      },
      reconnect: () => setRecoveryAttempt((value) => value + 1),
      recovered: () => {
        reloading.current = false;
        setRecovering(false);
        setBusy(false);
      },
      failed: () => {
        playbackFailed.current = true;
        wantsPlayback.current = false;
        hlsRef.current?.stopLoad();
        v.pause();
        setRecovering(false);
        setBusy(false);
        setPlaying(false);
        setError(
          "Não foi possível recuperar a transmissão. Tente novamente em instantes.",
        );
      },
    });
    livePlayback.current = controller;
    return () => {
      cancelled = true;
      controller.stop();
      livePlayback.current = null;
    };
  }, [url, live, attempt]);
  useEffect(() => {
    const v = video.current;
    if (!v || !url || live) return;
    const recovery = startPlaybackRecovery({
      snapshot: () => ({
        // Give a guest's in-place pause/play retry time to restore progress.
        loadingSharedVideo:
          !!sync && (sync.guest || v.readyState < 3 || v.seeking),
        position: startApplied.current ? v.currentTime : initial.current,
        ready: startApplied.current,
        download: v.error
          ? "failed"
          : hlsRef.current
            ? "hls"
            : v.networkState === v.NETWORK_LOADING
              ? "loading"
              : "idle",
        seeking: v.seeking,
        bufferedEnd: bufferedEndAt(v.buffered, v.currentTime),
        duration: v.duration,
        segmentDuration:
          hlsRef.current?.latestLevelDetails?.targetduration ?? 6,
        active:
          wantsPlayback.current &&
          !playbackFailed.current &&
          !v.ended &&
          navigator.onLine &&
          (document.visibilityState === "visible" || isFloating(v)),
      }),
      refill: () => {
        // A native refill seeks even when frames are still advancing.
        if (sync && !hlsRef.current) return;
        bufferRestartPosition.current = v.currentTime;
        restartBuffering(v, hlsRef.current);
      },
      recover: (reason) => {
        bufferRestartPosition.current = undefined;
        reloading.current = true;
        setRecovering(reason === "stall");
        setBusy(true);
        setRecoveryAttempt((value) => value + 1);
      },
      recovered: () => {
        reloading.current = false;
        setRecovering(false);
        setBusy(false);
      },
      failed: () => {
        playbackFailed.current = true;
        wantsPlayback.current = false;
        v.pause();
        setRecovering(false);
        setBusy(false);
        setPlaying(false);
        setError(
          "Não foi possível retomar o vídeo. Seu ponto foi mantido; tente novamente.",
        );
      },
    });
    vodPlayback.current = recovery;
    return () => {
      recovery.stop();
      vodPlayback.current = null;
    };
  }, [url, live, attempt, sync]);
  useEffect(() => {
    const handler = () =>
      setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);
  useEffect(() => {
    if (!immersive) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || remoteKey(event) !== "Back") return;
      event.preventDefault();
      if (event.repeat) return;
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
      else setExpanded(false);
      frame.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", escape);
    };
  }, [immersive]);
  useEffect(() => {
    const handler = () => save();
    window.addEventListener("pagehide", handler);
    document.addEventListener("visibilitychange", handler);
    return () => {
      window.removeEventListener("pagehide", handler);
      document.removeEventListener("visibilitychange", handler);
    };
  }, [save]);
  const retry = () => {
    playbackFailed.current = false;
    wantsPlayback.current = access === "ready";
    setRecovering(false);
    setAttempt((a) => a + 1);
    frame.current?.focus({ preventScroll: true });
  };
  const togglePlay = () => {
    if (access !== "ready") return;
    const v = video.current;
    if (v) {
      if (sync) {
        sync.command(v.paused ? "play" : "pause", v.currentTime);
        return;
      }
      if (!wantsPlayback.current || (!reloading.current && v.paused)) {
        wantsPlayback.current = true;
        if (live) {
          livePlayback.current?.resume();
          return;
        }
        if (vodPlayback.current?.resume()) return;
        void v
          .play()
          .catch(() =>
            setError("Toque em tentar novamente para reabrir o vídeo."),
          );
      } else {
        wantsPlayback.current = false;
        v.pause();
        setPlaying(false);
        setBusy(false);
        setRecovering(false);
      }
    }
  };
  const seek = (value: number) => {
    const v = video.current;
    if (v && Number.isFinite(v.duration)) {
      const target = Math.max(0, Math.min(v.duration, value));
      if (sync) sync.command("seek", target);
      else v.currentTime = target;
    }
  };
  const skip = (seconds: number) =>
    seek((video.current?.currentTime ?? position) + seconds);
  const changeVolume = (value: number) => {
    if (video.current) {
      video.current.volume = value;
      video.current.muted = value === 0;
      setVolume(value);
      if (preferences) setPreferences?.({ ...preferences, volume: value });
    }
  };
  const toggleFullscreen = () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    const player = frame.current;
    if (document.fullscreenEnabled && player?.requestFullscreen) {
      void player
        .requestFullscreen({ navigationUI: "hide" })
        .catch(() => setExpanded(true));
      return;
    }
    const v = video.current;
    if (v?.webkitSupportsFullscreen && v.webkitEnterFullscreen) {
      try {
        v.webkitEnterFullscreen();
        return;
      } catch {
        // WebKit can refuse fullscreen for the current video.
      }
    }
    setExpanded(true);
  };
  return (
    <div
      className={`player ${immersive ? "is-fullscreen" : ""} ${expanded ? "is-expanded" : ""} ${controlsHidden ? "controls-hidden" : ""}`}
      ref={frame}
      tabIndex={0}
      aria-label={`Player: ${episode?.title || media.title}`}
      onPointerMove={revealControls}
      onPointerDownCapture={(event) => {
        revealOnlyTouch.current =
          event.pointerType === "touch" &&
          controlsHidden &&
          event.target === video.current;
        revealControls();
      }}
      onPointerUp={revealControls}
      onFocusCapture={revealControls}
      onBlurCapture={revealControls}
      onKeyDownCapture={revealControls}
      onKeyDown={(e) => {
        if (
          e.defaultPrevented ||
          e.metaKey ||
          e.ctrlKey ||
          e.altKey ||
          e.shiftKey
        )
          return;
        if (["MediaPlay", "MediaPause", "MediaPlayPause"].includes(e.key)) {
          e.preventDefault();
          if (
            !e.repeat &&
            (e.key === "MediaPlayPause" ||
              (e.key === "MediaPlay") !== wantsPlayback.current)
          ) {
            if (error) retry();
            else togglePlay();
          }
          return;
        }
        if (
          !live &&
          (e.key === "MediaFastForward" || e.key === "MediaRewind")
        ) {
          e.preventDefault();
          skip(e.key === "MediaFastForward" ? 10 : -10);
          return;
        }
        if ((e.target as HTMLElement).closest("button,input,select")) return;
        const key = remoteKey(e);
        if (e.key === " " || key === "Enter") {
          e.preventDefault();
          if (e.repeat) return;
          if (error) retry();
          else togglePlay();
        }
        if (key === "ArrowRight" && !live) {
          e.preventDefault();
          skip(10);
        }
        if (key === "ArrowLeft" && !live) {
          e.preventDefault();
          skip(-10);
        }
        if (e.key === "f") toggleFullscreen();
      }}
    >
      <video
        ref={video}
        playsInline
        preload={
          live || (sync && (!sync.guest || sync.mobileGuest))
            ? "auto"
            : "metadata"
        }
        aria-label={episode?.title || media.title}
        onClick={() => {
          if (revealOnlyTouch.current) {
            revealOnlyTouch.current = false;
            return;
          }
          togglePlay();
        }}
        onDoubleClick={toggleFullscreen}
        onPlay={(event) => {
          if (
            live &&
            !wantsPlayback.current &&
            !isFloating(event.currentTarget)
          ) {
            video.current?.pause();
            return;
          }
          wantsPlayback.current = true;
          // Native controls (e.g. fullscreen) bypass togglePlay.
          if (vodPlayback.current?.resume()) return;
          setPlaying(true);
        }}
        onPause={(event) => {
          // pause() followed by play() queues a stale pause event.
          if (sync && !event.currentTarget.paused) return;
          if (reloading.current && wantsPlayback.current && !sync) return;
          if (sync) {
            reloading.current = false;
            setBusy(false);
            setRecovering(false);
          }
          // The browser can emit pause before ended/error. A live source ending
          // unexpectedly is not an intentional user pause.
          if (
            live &&
            wantsPlayback.current &&
            (video.current?.ended || video.current?.error)
          ) {
            reloading.current = true;
            return;
          }
          wantsPlayback.current = false;
          vodPlayback.current?.pause();
          setPlaying(false);
          save();
        }}
        onWaiting={(event) => {
          const v = event.currentTarget;
          if (
            wantsPlayback.current &&
            !(
              bufferRestartPosition.current !== undefined &&
              bufferedEndAt(v.buffered, v.currentTime) - v.currentTime > 2
            )
          )
            setBusy(true);
        }}
        onPlaying={() => {
          reloading.current = false;
          if (!recovering) setBusy(false);
        }}
        onCanPlay={() => {
          if (!wantsPlayback.current) setBusy(false);
        }}
        onLoadedMetadata={(event) => {
          const v = event.currentTarget;
          if (v !== video.current) return;
          v.volume = volume;
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
          // Guest positioning belongs to the sync controller. Playback can
          // already advance before the browser knows the final duration.
          if (sync?.guest) startApplied.current = true;
          else if (
            !startApplied.current &&
            !live &&
            Number.isFinite(v.duration)
          ) {
            v.currentTime = Math.min(initial.current, v.duration);
            startApplied.current = true;
          }
        }}
        onTimeUpdate={(event) => {
          const v = event.currentTarget;
          if (v !== video.current) return;
          if (
            !v.seeking &&
            bufferRestartPosition.current !== undefined &&
            v.currentTime > bufferRestartPosition.current + 0.05
          )
            bufferRestartPosition.current = undefined;
          if (startApplied.current || live) setPosition(v.currentTime);
          if (Number.isFinite(v.duration)) setDuration(v.duration);
          if (Date.now() - lastSaved.current > 5000) {
            save();
            lastSaved.current = Date.now();
          }
        }}
        onEnded={() => {
          if (live) {
            reloading.current = true;
            setBusy(true);
            livePlayback.current?.interrupt("network");
            return;
          }
          wantsPlayback.current = false;
          save();
          setPlaying(false);
          if (preferences?.autoplayNext) onNext?.();
        }}
        onError={() => {
          if (live && [2, 3].includes(video.current?.error?.code ?? 0)) {
            reloading.current = true;
            livePlayback.current?.interrupt("media");
            return;
          }
          if (video.current?.getAttribute("src")) {
            if (
              !live &&
              [2, 3].includes(video.current.error?.code ?? 0) &&
              (wantsPlayback.current || !sync?.guest)
            ) {
              reloading.current = wantsPlayback.current;
              setBusy(wantsPlayback.current);
              return;
            }
            playbackFailed.current = true;
            setError(
              "O vídeo está indisponível ou usa um formato não suportado. Tente outra versão do conteúdo.",
            );
            setBusy(false);
          }
        }}
      />
      {room?.status && !busy && !error && (
        <div role="status" className="duo-status">
          {room.status}
        </div>
      )}
      {needsApproval && !error && (!busy || access !== "required") && (
        <div className="player-center duo-approval">
          <button
            type="button"
            className="button primary"
            disabled={access === "starting"}
            onClick={() => void sync?.authorize()}
          >
            {access === "starting" ? (
              <LoaderCircle size={18} className="spin" />
            ) : (
              <Play size={18} fill="currentColor" />
            )}
            {access === "required"
              ? "Liberar reprodução"
              : access === "starting"
                ? "Iniciando…"
                : "Reproduzir agora"}
          </button>
          <span>
            {access === "required"
              ? "O vídeo fica pausado até um dos dois dar play."
              : "O navegador precisa de um toque aqui para iniciar o vídeo."}
          </span>
        </div>
      )}
      {(busy || preparingGuest) &&
        !error &&
        (!needsApproval || access === "required") && (
          <div className="player-center" role="status" aria-live="polite">
            <LoaderCircle className="spin" size={34} />
            <span>
              {preparingGuest
                ? "Preparando o vídeo…"
                : live
                  ? recovering
                    ? "Recuperando transmissão…"
                    : "Preparando transmissão…"
                  : recovering
                    ? "Recuperando reprodução…"
                    : "Carregando vídeo…"}
            </span>
          </div>
        )}
      {access === "ready" && !busy && !playing && !error && (
        <button
          className="big-play"
          aria-label="Reproduzir"
          onClick={togglePlay}
        >
          <Play size={30} fill="currentColor" />
        </button>
      )}
      {error && (
        <div className="player-error" role="alert">
          <RadioIcon />
          <h3>Vamos tentar de novo?</h3>
          <p>{error}</p>
          <button className="button primary" onClick={retry}>
            <RefreshCw size={17} /> Tentar novamente
          </button>
        </div>
      )}
      {!error && (
        <div className="player-controls">
          {!live && (
            <input
              className="seek"
              disabled={access !== "ready"}
              aria-label="Posição do vídeo"
              type="range"
              min="0"
              max={duration || 1}
              step="1"
              value={Math.min(position, duration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
              style={
                {
                  "--progress": `${duration ? (position / duration) * 100 : 0}%`,
                } as React.CSSProperties
              }
            />
          )}
          <div className="control-row">
            <button
              disabled={access !== "ready"}
              aria-label={playing || (live && busy) ? "Pausar" : "Reproduzir"}
              onClick={togglePlay}
            >
              {playing || (live && busy) ? (
                <Pause fill="currentColor" />
              ) : (
                <Play fill="currentColor" />
              )}
            </button>
            {!live && (
              <>
                <button
                  disabled={access !== "ready"}
                  className="skip-control"
                  aria-label="Voltar 10 segundos"
                  onClick={() => skip(-10)}
                >
                  <RotateCcw size={20} />
                </button>
                <button
                  disabled={access !== "ready"}
                  className="skip-control"
                  aria-label="Avançar 10 segundos"
                  onClick={() => skip(10)}
                >
                  <RotateCw size={20} />
                </button>
              </>
            )}
            <button
              aria-label={volume ? "Silenciar" : "Ativar som"}
              onClick={() => changeVolume(volume ? 0 : 1)}
            >
              {volume ? <Volume2 size={21} /> : <VolumeX size={21} />}
            </button>
            <input
              className="volume"
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step=".05"
              value={volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
            />
            {live ? (
              <span className="live-indicator">
                <i /> AO VIVO
              </span>
            ) : (
              <span className="player-time">
                {clockLabel(position)}
                <span> / {clockLabel(duration)}</span>
              </span>
            )}
            <div className="control-spacer" />
            {onNext && (
              <button aria-label="Próximo episódio" onClick={onNext}>
                <SkipForward size={21} />
              </button>
            )}
            {levels.length > 1 && (
              <DropdownSelect
                className="quality-select"
                placement="above"
                label="Qualidade do vídeo"
                value={quality}
                onChange={(value) => {
                  setQuality(value);
                  if (hlsRef.current) hlsRef.current.currentLevel = value;
                }}
                options={[
                  { value: -1, label: "Auto" },
                  ...levels.map((level) => ({
                    value: level.index,
                    label: level.height
                      ? `${level.height}p`
                      : `Opção ${level.index + 1}`,
                  })),
                ]}
              />
            )}
            {!live && room && (
              <TogetherControls
                room={room}
                pause={() => {
                  if (video.current && !video.current.paused) togglePlay();
                }}
              />
            )}
            <ShareButton media={media} episode={episode} />
            <FloatingButton video={video} disabled={access !== "ready"} />
            <button
              aria-label={immersive ? "Sair da tela cheia" : "Tela cheia"}
              onClick={toggleFullscreen}
            >
              {immersive ? <Minimize size={21} /> : <Maximize size={21} />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
function RadioIcon() {
  return (
    <div className="error-symbol">
      <Play size={24} />
    </div>
  );
}
