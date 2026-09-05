"use client";
import Image from "next/image";
import { Film, Radio, Tv } from "lucide-react";
import { useState } from "react";
import type { MediaKind } from "@/types/media";
import { publicImage, stableId } from "@/lib/media";
export function Artwork({
  src,
  title,
  kind = "movie",
  priority = false,
  className = "",
}: {
  src?: string;
  title: string;
  kind?: MediaKind;
  priority?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState("");
  const safe = publicImage(src);
  const Icon = kind === "channel" ? Radio : kind === "series" ? Tv : Film;
  return (
    <div
      className={`artwork ${className}`}
      style={
        {
          "--art-hue": parseInt(stableId(title).slice(0, 3), 36) % 360,
        } as React.CSSProperties
      }
    >
      {safe && failed !== safe ? (
        <Image
          src={safe}
          alt={title}
          fill
          unoptimized
          sizes="(max-width: 640px) 45vw, (max-width: 1000px) 24vw, 18vw"
          priority={priority}
          onError={() => setFailed(safe)}
        />
      ) : (
        <div className="artwork-fallback">
          <Icon strokeWidth={1} />
          <span>{title}</span>
        </div>
      )}
    </div>
  );
}
