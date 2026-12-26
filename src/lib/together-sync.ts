import { readShare } from "./share";

export type SharedItem = NonNullable<ReturnType<typeof readShare>> & {
  sequence: number;
  hasNext: boolean;
};

type Command = "play" | "pause" | "seek";
type Message =
  | { type: "media"; hash: string; hasNext: boolean }
  | { type: "state"; position: number; playing: boolean; waiting: boolean }
  | { type: "command"; action: Command; position: number }
  | { type: "buffer"; waiting: boolean }
  | { type: "next" }
  | { type: "ping" | "pong"; time: number };

function validPosition(value: number) {
  return Number.isFinite(value) && value >= 0;
}

// The host orders commands from both sides. Only explicit controls emit
// commands, so applying a remote play/pause/seek cannot echo back.
export function startSync(
  channel: RTCDataChannel,
  guest: boolean,
  onMedia: (item: SharedItem) => void,
  onStatus: (text: string) => void,
) {
  let video: HTMLVideoElement | undefined;
  let sequence = 0;
  let next: (() => void) | undefined;
  let playing = false;
  let waiting = false;
  let peerWaiting = false;
  let latency = 0;
  let lastState: Extract<Message, { type: "state" }> | undefined;
  let unbind: (() => void) | undefined;

  function send(message: Message) {
    if (channel.readyState === "open")
      channel.send(JSON.stringify({ ...message, sequence }));
  }
  function publish() {
    if (guest || !video || (video.readyState < 1 && !waiting)) return;
    send({ type: "state", position: video.currentTime, playing, waiting });
  }
  function apply() {
    const v = video;
    if (!v) return;
    onStatus(
      playing && peerWaiting ? "Esperando a outra pessoa carregar…" : "",
    );
    if (!playing || peerWaiting) {
      if (!v.paused) v.pause();
    } else if (v.paused && !v.ended && !v.error) {
      void v.play().catch((error: unknown) => {
        if (
          video !== v ||
          !playing ||
          peerWaiting ||
          (error instanceof Error && error.name === "AbortError")
        )
          return;
        command("pause", v.currentTime);
        onStatus("Toque em reproduzir para continuar juntos.");
      });
    }
  }
  function seek(value: number) {
    if (video && Number.isFinite(video.duration))
      video.currentTime = Math.min(video.duration, value);
  }
  function command(action: Command, position: number) {
    if (!video || !validPosition(position)) return;
    if (action === "seek") seek(position);
    else {
      playing = action === "play";
      if (playing && video.ended) seek(0);
    }
    apply();
    if (guest) send({ type: "command", action, position });
    else publish();
  }

  function follow(state: Extract<Message, { type: "state" }>) {
    lastState = state;
    if (!video || video.readyState < 1) return;
    playing = state.playing;
    peerWaiting = state.waiting;
    const running = playing && !peerWaiting && !waiting;
    const target = state.position + (running ? latency : 0);
    const drift = target - video.currentTime;
    if (!video.seeking && !waiting && Math.abs(drift) > (running ? 0.45 : 0.06))
      seek(target);
    video.playbackRate =
      running && Math.abs(drift) > 0.06 && Math.abs(drift) <= 0.45
        ? 1 + Math.sign(drift) * 0.05
        : 1;
    apply();
  }

  channel.onmessage = ({ data }) => {
    if (typeof data !== "string" || data.length > 65536) return;
    let m: Message & { sequence: number };
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    if (!m || !Number.isSafeInteger(m.sequence)) return;
    if (
      m.type === "media" &&
      guest &&
      m.sequence > sequence &&
      typeof m.hash === "string"
    ) {
      const item = readShare(m.hash);
      if (!item || item.media.kind === "channel") return;
      unbind?.();
      sequence = m.sequence;
      lastState = undefined;
      onMedia({ ...item, sequence, hasNext: m.hasNext === true });
      return;
    }
    if (m.sequence !== sequence) return;
    if (guest) {
      if (
        m.type === "state" &&
        validPosition(m.position) &&
        typeof m.playing === "boolean" &&
        typeof m.waiting === "boolean"
      )
        follow(m);
      if (m.type === "pong" && Number.isFinite(m.time))
        latency = Math.max(
          0,
          Math.min(0.4, (performance.now() - m.time) / 2000),
        );
    } else if (video) {
      if (m.type === "ping" && Number.isFinite(m.time))
        send({ type: "pong", time: m.time });
      if (m.type === "buffer" && typeof m.waiting === "boolean") {
        peerWaiting = m.waiting;
        apply();
        publish();
      }
      if (m.type === "command" && ["play", "pause", "seek"].includes(m.action))
        command(m.action, m.position);
      if (m.type === "next") {
        const advance = next;
        next = undefined;
        advance?.();
      }
    }
  };

  const timer = setInterval(() => {
    if (guest) send({ type: "ping", time: performance.now() });
    else publish();
  }, 1000);

  return {
    guest,
    command,
    next: () => send({ type: "next" }),
    attach(v: HTMLVideoElement, hash: string, onNext?: () => void) {
      video = v;
      next = onNext;
      waiting = false;
      peerWaiting = false;
      function buffer(value: boolean) {
        if (waiting === value) return;
        waiting = value;
        if (guest) send({ type: "buffer", waiting });
        else publish();
      }
      const stall = () => buffer(true);
      const ready = () => {
        const wasWaiting = waiting;
        buffer(false);
        if (guest && wasWaiting && lastState) follow(lastState);
      };
      const loaded = () => {
        if (guest && lastState) follow(lastState);
        else publish();
      };
      const ended = () => {
        if (!guest) {
          playing = false;
          publish();
        }
      };
      v.addEventListener("waiting", stall);
      v.addEventListener("emptied", stall);
      v.addEventListener("error", stall);
      v.addEventListener("canplay", ready);
      v.addEventListener("playing", ready);
      v.addEventListener("loadedmetadata", loaded);
      v.addEventListener("ended", ended);
      if (!guest) {
        sequence++;
        playing = !v.paused || sequence > 1;
        peerWaiting = true;
        send({ type: "media", hash, hasNext: !!onNext });
        apply();
        publish();
      } else {
        send({ type: "buffer", waiting: v.readyState < 3 });
        waiting = v.readyState < 3;
        if (lastState) follow(lastState);
      }
      const detach = () => {
        v.removeEventListener("waiting", stall);
        v.removeEventListener("emptied", stall);
        v.removeEventListener("error", stall);
        v.removeEventListener("canplay", ready);
        v.removeEventListener("playing", ready);
        v.removeEventListener("loadedmetadata", loaded);
        v.removeEventListener("ended", ended);
        v.playbackRate = 1;
        if (video === v) video = undefined;
      };
      unbind = detach;
      return detach;
    },
    close() {
      clearInterval(timer);
      unbind?.();
      channel.onmessage = null;
    },
  };
}
