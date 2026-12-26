"use client";
import { useRef } from "react";
import Link from "@/lib/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Media } from "@/types/media";
import type { ContinueEntry } from "@/lib/continue-watching";
import { MediaCard } from "./media-card";
export function MediaRail({
  title,
  items,
  href,
  landscape = false,
  resume = false,
  continuations,
}: {
  title: string;
  items: Media[];
  href?: string;
  landscape?: boolean;
  resume?: boolean;
  continuations?: Record<string, ContinueEntry>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  if (!items.length) return null;
  return (
    <section className="media-section" aria-label={title}>
      <div className="section-heading">
        <h2>{title}</h2>
        <div className="rail-actions">
          {href && (
            <Link href={href}>
              Ver todos <ArrowRight size={14} />
            </Link>
          )}
          <button
            aria-label={`Voltar em ${title}`}
            onClick={() =>
              ref.current?.scrollBy({ left: -600, behavior: "smooth" })
            }
          >
            <ArrowLeft size={17} />
          </button>
          <button
            aria-label={`Avançar em ${title}`}
            onClick={() =>
              ref.current?.scrollBy({ left: 600, behavior: "smooth" })
            }
          >
            <ArrowRight size={17} />
          </button>
        </div>
      </div>
      <div ref={ref} className={`media-rail ${landscape ? "wide-rail" : ""}`}>
        {items.slice(0, 18).map((item) => (
          <MediaCard
            key={item.id}
            item={item}
            landscape={landscape}
            resume={resume}
            continuation={continuations?.[item.id]}
          />
        ))}
      </div>
    </section>
  );
}
