// Only count the contiguous range at the playhead, not data beyond a gap.
export function bufferedEndAt(buffered: TimeRanges, position: number) {
  for (let index = 0; index < buffered.length; index++) {
    if (buffered.start(index) <= position && buffered.end(index) >= position)
      return buffered.end(index);
  }
  return position;
}

export function restartBuffering(
  video: Pick<HTMLVideoElement, "currentTime" | "preload">,
  hls: {
    stopLoad(): void;
    startLoad(position: number, skipSeek: boolean): void;
  } | null,
) {
  if (hls) {
    // Restart requests without detaching MediaSource, flushing buffers or seeking.
    hls.stopLoad();
    hls.startLoad(video.currentTime, true);
  } else {
    // Native media offers no request-restart API. A same-position seek is a
    // best-effort wake-up; never use load(), which would discard buffered media.
    video.preload = "auto";
    video.currentTime = video.currentTime;
  }
}
