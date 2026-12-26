"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { shareUrl } from "@/lib/share";
import type { Episode, Media } from "@/types/media";

export async function copyLink(link: string, button: HTMLButtonElement) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(link);
      return true;
    } catch {
      // Try selection-based copying when clipboard permissions are restricted.
    }
  }
  // The HTTP deployment has no Clipboard API. Stay inside the fullscreen element.
  const field = document.createElement("input");
  field.readOnly = true;
  field.value = link;
  field.style.cssText = "position:absolute;opacity:0;pointer-events:none";
  button.after(field);
  try {
    field.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    button.focus({ preventScroll: true });
  }
}

const warning =
  "O link pode revelar seu usuário e senha do provedor. Envie só para quem você confia.";

export function ShareButton({
  media,
  episode,
}: {
  media: Media;
  episode?: Episode;
}) {
  const [status, setStatus] = useState<"copied" | "error" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function show(message: "copied" | "error") {
    clearTimeout(timer.current);
    setStatus(message);
    timer.current = setTimeout(() => setStatus(null), 4500);
  }

  return (
    <>
      <button
        type="button"
        aria-label="Compartilhar transmissão"
        title={`Compartilhar transmissão — ${warning}`}
        onClick={async (event) => {
          const button = event.currentTarget;
          try {
            const link = shareUrl(window.location.origin, media, episode);
            if (await copyLink(link, button)) {
              show("copied");
            } else {
              window.prompt(`Copie o link para compartilhar. ${warning}`, link);
            }
          } catch {
            show("error");
          }
        }}
      >
        {status === "copied" ? (
          <Check size={21} color="var(--mint)" />
        ) : (
          <Share2 size={21} />
        )}
      </button>
      <div role="status" className="share-status">
        {status === "copied" && (
          <>
            <strong>Link copiado</strong>
            {warning}
          </>
        )}
        {status === "error" && "Não foi possível gerar o link."}
      </div>
    </>
  );
}
