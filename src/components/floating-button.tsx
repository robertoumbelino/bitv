"use client";
import { useEffect, useState, type RefObject } from "react";
import { PictureInPicture2 } from "lucide-react";
import {
  enableAutomaticFloating,
  isFloating,
  supportsFloating,
  toggleFloating,
} from "@/lib/picture-in-picture";

export function FloatingButton({
  video,
  disabled,
}: {
  video: RefObject<HTMLVideoElement | null>;
  disabled: boolean;
}) {
  const [available, setAvailable] = useState(false);
  const [floating, setFloating] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const update = () => {
      setAvailable(supportsFloating(v));
      setFloating(isFloating(v));
      setFailed(false);
    };
    const events = [
      "loadedmetadata",
      "canplay",
      "playing",
      "emptied",
      "enterpictureinpicture",
      "leavepictureinpicture",
      "webkitpresentationmodechanged",
    ];
    for (const event of events) v.addEventListener(event, update);
    update();
    const cleanup = disabled ? undefined : enableAutomaticFloating(v);
    return () => {
      cleanup?.();
      for (const event of events) v.removeEventListener(event, update);
    };
  }, [video, disabled]);
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), 4000);
    return () => clearTimeout(timer);
  }, [failed]);
  if (!available) return null;
  const label = floating ? "Voltar ao player" : "Vídeo flutuante";
  return (
    <>
      <button
        type="button"
        className="floating-button"
        disabled={disabled && !floating}
        aria-label={label}
        title={label}
        aria-pressed={floating}
        onClick={async () => {
          const v = video.current;
          if (!v) return;
          try {
            await toggleFloating(v);
            setFloating(isFloating(v));
          } catch {
            setFailed(true);
          }
        }}
      >
        <PictureInPicture2 size={21} />
      </button>
      {failed && (
        <div className="share-status" role="status">
          O navegador não conseguiu abrir o vídeo flutuante. Tente com o vídeo
          em reprodução.
        </div>
      )}
    </>
  );
}
