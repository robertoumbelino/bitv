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
import { useLibrary } from "./library-context";
export function Player({
  media,
  episode,
  onNext,
}: {
  media: Media;
  episode?: Episode;
  onNext?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    frame = useRef<HTMLDivElement>(null),
    hlsRef = useRef<Hls | null>(null);
  const { progress, saveProgress, preferences, setPreferences } = useLibrary();
  const [playing, setPlaying] = useState(false),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [position, setPosition] = useState(0),
    [duration, setDuration] = useState(0),
    [volume, setVolume] = useState(preferences.volume),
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
      // Keep keyboard navigation, slider dragging and open quality menus usable.
      if (
        controls?.querySelector(":focus-visible, :active") ||
        (document.activeElement?.tagName === "SELECT" &&
          controls?.contains(document.activeElement))
      ) {
        controlsTimer.current = setTimeout(hideWhenIdle, 3000);
        return;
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
  const saved = progress[media.id],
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
        startApplied.current
      )
        saveProgress({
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
    setBusy(true);
    setError("");
    startApplied.current = false;
    setLevels([]);
    setQuality(-1);
    const start = () => {
      if (!cancelled)
        void v.play().catch(() => {
          if (!cancelled) setBusy(false);
        });
    };
    void api<{ url: string; hls: boolean }>("play", { url })
      .then(async (result) => {
        if (cancelled) return;
        if (result.hls || live) {
          const { default: HlsClass } = await import("hls.js");
          if (cancelled) return;
          if (HlsClass.isSupported()) {
            const hls = new HlsClass({
              enableWorker: true,
              maxBufferLength: 30,
              backBufferLength: 30,
            });
            hlsRef.current = hls;
            hls.on(HlsClass.Events.MANIFEST_PARSED, () => {
              setLevels(
                hls.levels.map((level, index) => ({
                  height: level.height,
                  index,
                })),
              );
              start();
            });
            hls.on(HlsClass.Events.ERROR, (_, data) => {
              if (data.fatal && !cancelled) {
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
            v.src = result.url;
            start();
          } else {
            setError("Este navegador não suporta a reprodução deste stream.");
            setBusy(false);
          }
        } else {
          v.src = result.url;
          start();
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          setBusy(false);
        }
      });
    return () => {
      cancelled = true;
      save(v);
      if (!live && startApplied.current && Number.isFinite(v.currentTime))
        initial.current = v.currentTime;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [url, live, attempt, save]);
  useEffect(() => {
    const handler = () =>
      setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", escape);
    };
  }, [expanded]);
  useEffect(() => {
    const handler = () => save();
    window.addEventListener("pagehide", handler);
    document.addEventListener("visibilitychange", handler);
    return () => {
      window.removeEventListener("pagehide", handler);
      document.removeEventListener("visibilitychange", handler);
    };
  }, [save]);
  const togglePlay = () => {
    const v = video.current;
    if (v) {
      if (v.paused)
        void v
          .play()
          .catch(() =>
            setError("Toque em tentar novamente para reabrir o vídeo."),
          );
      else v.pause();
    }
  };
  const seek = (value: number) => {
    const v = video.current;
    if (v && Number.isFinite(v.duration))
      v.currentTime = Math.max(0, Math.min(v.duration, value));
  };
  const changeVolume = (value: number) => {
    if (video.current) {
      video.current.volume = value;
      video.current.muted = value === 0;
      setVolume(value);
      setPreferences({ ...preferences, volume: value });
    }
  };
  const toggleFullscreen = () => {
    if (expanded) setExpanded(false);
    else if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    else if (frame.current?.requestFullscreen)
      void frame.current.requestFullscreen().catch(() => setExpanded(true));
    else setExpanded(true);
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
        if ((e.target as HTMLElement).closest("button,input,select")) return;
        if (e.key === " ") {
          e.preventDefault();
          togglePlay();
        }
        if (e.key === "ArrowRight" && !live) {
          e.preventDefault();
          seek(position + 10);
        }
        if (e.key === "ArrowLeft" && !live) {
          e.preventDefault();
          seek(position - 10);
        }
        if (e.key === "f") toggleFullscreen();
      }}
    >
      <video
        ref={video}
        playsInline
        preload="metadata"
        aria-label={episode?.title || media.title}
        onClick={() => {
          if (revealOnlyTouch.current) {
            revealOnlyTouch.current = false;
            return;
          }
          togglePlay();
        }}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setPlaying(true);
          setBusy(false);
        }}
        onPause={() => {
          setPlaying(false);
          save();
        }}
        onWaiting={() => setBusy(true)}
        onPlaying={() => setBusy(false)}
        onCanPlay={() => setBusy(false)}
        onLoadedMetadata={(event) => {
          const v = event.currentTarget;
          if (v !== video.current) return;
          v.volume = volume;
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
          if (!startApplied.current && !live) {
            v.currentTime = Math.min(
              initial.current,
              Math.max(0, v.duration - 1),
            );
            startApplied.current = true;
          }
        }}
        onTimeUpdate={(event) => {
          const v = event.currentTarget;
          if (v !== video.current) return;
          setPosition(v.currentTime);
          if (Number.isFinite(v.duration)) setDuration(v.duration);
          if (Date.now() - lastSaved.current > 5000) {
            save();
            lastSaved.current = Date.now();
          }
        }}
        onEnded={() => {
          save();
          setPlaying(false);
          if (preferences.autoplayNext) onNext?.();
        }}
        onError={() => {
          if (video.current?.getAttribute("src")) {
            setError(
              "O vídeo está indisponível ou usa um formato não suportado. Tente outra versão do conteúdo.",
            );
            setBusy(false);
          }
        }}
      />
      {busy && !error && (
        <div className="player-center">
          <LoaderCircle className="spin" size={34} />
          <span>Preparando seu vídeo…</span>
        </div>
      )}
      {!busy && !playing && !error && (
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
          <button
            className="button primary"
            onClick={() => setAttempt((a) => a + 1)}
          >
            <RefreshCw size={17} /> Tentar novamente
          </button>
        </div>
      )}
      {!error && (
        <div className="player-controls">
          {!live && (
            <input
              className="seek"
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
              aria-label={playing ? "Pausar" : "Reproduzir"}
              onClick={togglePlay}
            >
              {playing ? (
                <Pause fill="currentColor" />
              ) : (
                <Play fill="currentColor" />
              )}
            </button>
            {!live && (
              <>
                <button
                  className="skip-control"
                  aria-label="Voltar 10 segundos"
                  onClick={() => seek(position - 10)}
                >
                  <RotateCcw size={20} />
                </button>
                <button
                  className="skip-control"
                  aria-label="Avançar 10 segundos"
                  onClick={() => seek(position + 10)}
                >
                  <RotateCw size={20} />
                </button>
              </>
            )}
            <button
              aria-label={volume ? "Silenciar" : "Ativar som"}
              onClick={() => changeVolume(volume ? 0 : 0.8)}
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
              <select
                aria-label="Qualidade do vídeo"
                value={quality}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  setQuality(value);
                  if (hlsRef.current) hlsRef.current.currentLevel = value;
                }}
              >
                <option value={-1}>Auto</option>
                {levels.map((level) => (
                  <option key={level.index} value={level.index}>
                    {level.height
                      ? `${level.height}p`
                      : `Opção ${level.index + 1}`}
                  </option>
                ))}
              </select>
            )}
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
