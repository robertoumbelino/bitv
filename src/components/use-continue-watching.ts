"use client";
import { useEffect, useMemo, useState } from "react";
import type { Media } from "@/types/media";
import {
  getContinueEntry,
  hasContinueActivity,
  type ContinueEntry,
} from "@/lib/continue-watching";
import { useLibrary } from "./library-context";

export function useContinueWatching() {
  const { index, preferences, progress, watched, getDetails } = useLibrary();
  const [details, setDetails] = useState(new Map<Media, Media>());
  const candidates = useMemo(
    () =>
      [...new Set([...Object.keys(progress), ...Object.keys(watched)])]
        .map((id) => index.get(id))
        .filter(
          (media): media is Media =>
            !!media &&
            media.kind !== "channel" &&
            (preferences.showAdult || !media.adult) &&
            hasContinueActivity(progress[media.id], watched[media.id]),
        ),
    [index, preferences.showAdult, progress, watched],
  );

  useEffect(() => {
    let active = true;
    const series = candidates.filter(
      (media) => media.kind === "series" && !media.episodes?.length,
    );
    // Resolve only series with activity; getDetails reuses persisted provider metadata.
    void Promise.all(
      series.map(
        async (media) =>
          [media, await getDetails(media).catch(() => media)] as const,
      ),
    ).then((entries) => {
      if (active) setDetails(new Map(entries));
    });
    return () => {
      active = false;
    };
  }, [candidates, getDetails]);

  return candidates
    .map((media) =>
      getContinueEntry(
        details.get(media) ?? media,
        progress[media.id],
        watched[media.id],
      ),
    )
    .filter((entry): entry is ContinueEntry => !!entry)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
