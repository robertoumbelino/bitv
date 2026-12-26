import { isFloating } from "./picture-in-picture";
import { readShare } from "./share";
import { bufferedEndAt } from "./playback-buffer";

export type SharedItem = NonNullable<ReturnType<typeof readShare>> & {
  sequence: number;
  hasNext: boolean;
};

export type PlaybackAccess =
  "ready" | "required" | "starting" | "retry" | "waiting" | "preparing";
type Command = "play" | "pause" | "seek";
const playbackStates = {
  tap: "aguardando liberação no celular",
  loading: "aguardando dados do vídeo",
  seeking: "buscando a posição",
  waiting: "aguardando reprodução",
  playing: "reproduzindo",
  paused: "pausado",
  network: "erro de rede",
  decode: "erro ao decodificar o vídeo",
  error: "erro no vídeo",
};

type Sample = {
  status: keyof typeof playbackStates;
  position: number;
  reserve: number;
  seekId?: number;
  latency?: number;
};

type Message =
  | { type: "media"; hash: string; hasNext: boolean }
  | {
      type: "state";
      position: number;
      playing: boolean;
      waiting: boolean;
      seekId?: number;
      supportsGuestClock?: boolean;
      commandId?: number;
    }
  | { type: "command"; action: Command; position: number; commandId?: number }
  | {
      type: "buffer";
      waiting: boolean;
      approval?: boolean;
      preparing?: boolean;
    }
  | { type: "next" }
  | { type: "ping" | "pong"; time: number; sample?: Sample };

function validPosition(value: number) {
  return Number.isFinite(value) && value >= 0;
}

// Some browsers stop fetching as soon as the video pauses. Never wait
// for a buffer that requires a play gesture to grow.
function canPreloadMore(v: HTMLVideoElement) {
  if (v.error || v.networkState !== v.NETWORK_LOADING) return false;
  const target = Math.min(
    v.currentTime + 4,
    Number.isFinite(v.duration) ? v.duration : Infinity,
  );
  return bufferedEndAt(v.buffered, v.currentTime) < target - 0.05;
}

// The host orders commands from both sides. Only explicit controls emit
// commands, so applying a remote play/pause/seek cannot echo back.
export function startSync(
  channel: RTCDataChannel,
  guest: boolean,
  onMedia: (item: SharedItem) => void,
  onStatus: (text: string) => void,
  mobileGuest = false,
  onAccess: (access: PlaybackAccess) => void = () => {},
) {
  let video: HTMLVideoElement | undefined;
  let sequence = 0;
  let next: (() => void) | undefined;
  let playing = false;
  let waiting = false;
  let peerWaiting = false;
  let latency = 0;
  let lastPosition = 0;
  let remoteSample: Sample | undefined;
  let sampledAt = 0;
  let lastState: Extract<Message, { type: "state" }> | undefined;
  let unbind: (() => void) | undefined;
  let pendingMedia: Extract<Message, { type: "media" }> | undefined;
  let checkProgress: (() => void) | undefined;
  let seekId = 0;
  let commandId = 0;
  let appliedSeek: number | undefined;
  let driftSamples = 0;
  let lastCorrection = -Infinity;
  let needsTap = false;
  let starting: Promise<void> | undefined;
  let access: PlaybackAccess = "ready";
  let authorized = false;
  let pendingSource: string | undefined;
  let preparationTimer: ReturnType<typeof setTimeout> | undefined;

  function reportBuffer() {
    const approval = access !== "ready";
    send({
      type: "buffer",
      waiting: waiting || approval,
      approval,
      preparing: access === "preparing",
    });
  }
  function setAccess(value: PlaybackAccess) {
    if (access === value) return;
    access = value;
    onAccess(value);
  }

  // Load the native source once, inside the tap. Calling play() even
  // briefly here would start audio and engage the stall recovery logic.
  function deferNativeSource(url: string) {
    if (access !== "required") return false;
    pendingSource = url;
    return true;
  }

  async function authorize() {
    const v = video;
    if (!v) return;
    if (access === "required") {
      authorized = true;
      if (pendingSource || canPreloadMore(v)) {
        setAccess("preparing");
        reportBuffer();
        preparationTimer = setTimeout(finishPreparation, 3000);
        if (pendingSource) {
          v.src = pendingSource;
          pendingSource = undefined;
          v.load();
        }
      } else finishPreparation();
      return;
    }

    // Only a real play request blocked by the browser needs another tap.
    if (access !== "retry" || !playing) return;
    setAccess("starting");
    const request = v.play();
    starting = request;
    try {
      await request;
    } catch {
      if (video === v && starting === request) {
        starting = undefined;
        setAccess("retry");
        reportBuffer();
      }
      return;
    }
    if (video !== v || starting !== request) return;
    starting = undefined;
    finishPreparation();
  }

  function finishPreparation() {
    clearTimeout(preparationTimer);
    setAccess("ready");
    if (!playing && !video?.error) waiting = false;
    apply();
    reportBuffer();
  }

  function guestClock() {
    return mobileGuest && lastState?.supportsGuestClock === true;
  }

  function send(message: Message) {
    if (channel.readyState === "open")
      channel.send(JSON.stringify({ ...message, sequence }));
  }
  function publish() {
    if (guest || !video || (video.readyState < 1 && !waiting)) return;
    send({
      type: "state",
      position: video.currentTime,
      playing: playing && !pendingMedia,
      waiting,
      seekId,
      supportsGuestClock: true,
      commandId,
    });
  }
  function apply() {
    const v = video;
    if (!v) return;
    if (guest && access !== "ready") return;
    const waitForPeer = access !== "ready" || (peerWaiting && !waiting);
    onStatus(
      access === "preparing"
        ? "Preparando o vídeo no celular…"
        : access === "waiting"
          ? "Aguardando o convidado liberar a reprodução…"
          : needsTap
            ? "Toque em reproduzir para continuar juntos."
            : playing && waitForPeer
              ? "Esperando a outra pessoa carregar…"
              : "",
    );
    if (!playing || waitForPeer) {
      if (v.playbackRate !== 1) v.playbackRate = 1;
      starting = undefined;
      if (!v.paused) v.pause();
    } else if (v.paused && !v.ended && !v.error && !starting && !needsTap) {
      const request = v.play();
      starting = request;
      void request
        .catch((error: unknown) => {
          if (
            starting !== request ||
            video !== v ||
            !playing ||
            (peerWaiting && !waiting) ||
            (error instanceof Error && error.name === "AbortError")
          )
            return;
          if (
            mobileGuest &&
            error instanceof DOMException &&
            error.name === "NotAllowedError"
          ) {
            setAccess("retry");
            reportBuffer();
            return;
          }
          needsTap = true;
          command("pause", v.currentTime);
        })
        .finally(() => {
          if (starting === request) starting = undefined;
        });
    }
  }
  function seek(value: number) {
    if (video && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(video.duration, value);
      lastPosition = video.currentTime;
    }
  }
  function command(action: Command, position: number) {
    if (!video || !validPosition(position)) return;
    if (access !== "ready" && action !== "pause") return;
    if (action === "seek") {
      driftSamples = 0;
      if (!guest) seekId++;
      seek(position);
    } else {
      playing = action === "play";
      // Metadata can arrive during a tap, before the host answers. Replaying
      // its previous paused state here would cancel the user-initiated play.
      if (guest && lastState) lastState = { ...lastState, playing };
      if (playing) needsTap = false;
      if (playing && video.ended) seek(0);
    }
    apply();
    if (guest) {
      if (action !== "seek") commandId++;
      send({ type: "command", action, position, commandId });
    } else publish();
  }

  function follow(state: Extract<Message, { type: "state" }>) {
    if (!state.playing && (access === "retry" || access === "starting")) {
      starting = undefined;
      setAccess("ready");
      reportBuffer();
    }
    lastState = state;
    if (!video) return;
    if (video.readyState < 1) {
      // Some phones do not fetch metadata until play() is requested.
      // Leave a local tap intact until the host has received the command.
      if (
        mobileGuest &&
        (video.currentSrc || video.getAttribute("src")) &&
        (!state.playing || !needsTap)
      ) {
        playing = state.playing;
        peerWaiting = state.waiting;
        apply();
      }
      return;
    }
    const pausedNow = playing && !state.playing;
    if (needsTap && state.playing && !playing) {
      send({ type: "command", action: "pause", position: video.currentTime });
    }
    playing = state.playing;
    peerWaiting = state.waiting;
    const running =
      playing &&
      !peerWaiting &&
      !waiting &&
      video.readyState >= 3 &&
      !video.seeking;
    const target = state.position + (running ? latency : 0);
    const distance = Math.abs(target - video.currentTime);
    const revision = state.seekId ?? 0;
    // Jump once on initial metadata or an explicit seek. A periodic update
    // must not discard the phone's buffer while it is still fetching a frame.
    if (appliedSeek !== revision && Number.isFinite(video.duration)) {
      appliedSeek = revision;
      driftSamples = 0;
      const tolerance = guestClock() && revision === 0 ? 1 : 0.06;
      if (Math.abs(state.position - video.currentTime) > tolerance)
        seek(state.position);
      lastCorrection = performance.now();
    } else if (
      pausedNow &&
      !guestClock() &&
      !video.seeking &&
      !waiting &&
      distance > 0.15
    ) {
      seek(state.position);
    } else if (!guestClock()) {
      correctDrift(video, target, running);
    }
    apply();
  }

  function correctDrift(
    video: HTMLVideoElement,
    target: number,
    running: boolean,
  ) {
    const drift = target - video.currentTime;
    const distance = Math.abs(drift);
    let rate = 1;
    if (
      running &&
      !video.paused &&
      bufferedEndAt(video.buffered, Math.min(video.currentTime, target)) >=
        Math.max(video.currentTime, target) + 1
    ) {
      driftSamples = distance > 1 ? driftSamples + 1 : 0;
      if (driftSamples >= 2 && performance.now() - lastCorrection >= 5000) {
        seek(target);
        lastCorrection = performance.now();
        driftSamples = 0;
      } else if (distance > 0.1) {
        rate = 1 + Math.sign(drift) * 0.05;
      }
    } else driftSamples = 0;
    if (video.playbackRate !== rate) video.playbackRate = rate;
  }

  function playbackState(v: HTMLVideoElement): Sample["status"] {
    if (v.error?.code === 2) return "network";
    if (v.error?.code === 3) return "decode";
    if (v.error) return "error";
    if (access === "starting" || access === "preparing") return "loading";
    if (access !== "ready" || needsTap) return "tap";
    if (v.seeking) return "seeking";
    if (v.paused && !playing) return "paused";
    if (v.readyState < 3) return "loading";
    if (waiting) return "waiting";
    return v.paused ? "paused" : "playing";
  }

  function sample(v: HTMLVideoElement): Sample {
    return {
      status: playbackState(v),
      position: v.currentTime,
      reserve: Math.max(
        0,
        bufferedEndAt(v.buffered, v.currentTime) - v.currentTime,
      ),
      seekId: appliedSeek,
      latency: guestClock() ? latency : undefined,
    };
  }

  function receiveSample(v: HTMLVideoElement, info: Sample) {
    if (
      !validPosition(info.position) ||
      !validPosition(info.reserve) ||
      typeof info.status !== "string" ||
      !Object.hasOwn(playbackStates, info.status)
    )
      return;
    const previous = remoteSample;
    remoteSample = info;
    sampledAt = performance.now();
    // On a touch device leave native playback alone. Only the host adjusts
    // its speed or seeks to compensate for drift between explicit commands.
    if (
      info.latency === undefined ||
      !validPosition(info.latency) ||
      info.latency > 0.4 ||
      info.seekId !== seekId
    )
      return;
    const running =
      playing &&
      !waiting &&
      !peerWaiting &&
      !v.seeking &&
      v.readyState >= 3 &&
      info.status === "playing" &&
      (!previous || info.position > previous.position + 0.05);
    correctDrift(v, info.position + info.latency, running);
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
      commandId = 0;
      lastState = undefined;
      appliedSeek = undefined;
      needsTap = false;
      onMedia({ ...item, sequence, hasNext: m.hasNext === true });
      return;
    }
    if (m.sequence !== sequence) return;
    if (guest) {
      if (
        m.type === "state" &&
        // Ignore snapshots sent before the host received a local play
        // or pause. Older hosts omit the acknowledgement.
        (m.commandId === undefined || m.commandId >= commandId) &&
        validPosition(m.position) &&
        typeof m.playing === "boolean" &&
        typeof m.waiting === "boolean" &&
        (m.seekId === undefined || Number.isSafeInteger(m.seekId))
      )
        follow(m);
      if (m.type === "pong" && Number.isFinite(m.time))
        latency = Math.max(
          0,
          Math.min(0.4, (performance.now() - m.time) / 2000),
        );
    } else if (video) {
      if (m.type === "ping" && Number.isFinite(m.time)) {
        send({ type: "pong", time: m.time });
        if (m.sample) receiveSample(video, m.sample);
      }
      if (m.type === "buffer" && typeof m.waiting === "boolean") {
        // An already playing host must not auto-resume after mobile consent.
        if (pendingMedia && m.approval && sequence === 1) playing = false;
        pendingMedia = undefined;
        setAccess(
          m.preparing === true
            ? "preparing"
            : m.approval === true
              ? "waiting"
              : "ready",
        );
        peerWaiting = m.waiting;
        apply();
        publish();
      }
      if (
        m.type === "command" &&
        ["play", "pause", "seek"].includes(m.action)
      ) {
        if (m.commandId !== undefined && Number.isSafeInteger(m.commandId))
          commandId = m.commandId;
        command(m.action, m.position);
      }
      if (m.type === "next") {
        const advance = next;
        next = undefined;
        advance?.();
      }
    }
  };

  const timer = setInterval(() => {
    if (guest) {
      checkProgress?.();
      send({
        type: "ping",
        time: performance.now(),
        sample: video && sample(video),
      });
    } else {
      // A backgrounded tab may install its message handler after channel.open.
      if (pendingMedia && !channel.bufferedAmount) send(pendingMedia);
      publish();
    }
  }, 1000);

  return {
    guest,
    mobileGuest,
    authorize,
    deferNativeSource,
    playbackInfo() {
      const info = guest && video ? sample(video) : remoteSample;
      if (!info) return "";
      if (!guest && performance.now() - sampledAt > 5000)
        return "Sem atualização do convidado há mais de 5 segundos.";
      return `Convidado · ${playbackStates[info.status]} · ${info.position.toFixed(1)} s · ${info.reserve.toFixed(1)} s carregados à frente`;
    },
    command,
    next: () => send({ type: "next" }),
    attach(v: HTMLVideoElement, hash: string, onNext?: () => void) {
      video = v;
      setAccess(mobileGuest && !authorized ? "required" : "ready");
      next = onNext;
      remoteSample = undefined;
      driftSamples = 0;
      lastCorrection = performance.now();
      waiting = false;
      peerWaiting = false;
      lastPosition = v.currentTime;
      let stalledTicks = 0;
      let resuming = false;
      function buffer(value: boolean) {
        if (waiting === value) return;
        waiting = value;
        // If both videos need data, pausing both can suspend both downloads.
        // The first one to recover waits for the other.
        if (
          peerWaiting &&
          playing &&
          (!value || (v.paused && v.readyState >= 1))
        )
          apply();
        if (guest) reportBuffer();
        else publish();
      }
      const checkPreparation = () => {
        if (access === "preparing" && !canPreloadMore(v)) finishPreparation();
      };
      const resetPosition = () => {
        lastPosition = v.currentTime;
      };
      let waitTimer: ReturnType<typeof setTimeout> | undefined;
      const clearWait = () => {
        clearTimeout(waitTimer);
        waitTimer = undefined;
      };
      const stall = () => {
        clearWait();
        if (mobileGuest) resetPosition();
        buffer(true);
      };
      const onWaiting = () => {
        // Aligning the host to a phone can emit waiting and canplay in the
        // same turn. Don't pause the phone for a seek inside the PC buffer.
        if (
          !guest &&
          v.seeking &&
          bufferedEndAt(v.buffered, v.currentTime) > v.currentTime + 0.5
        ) {
          waitTimer ??= setTimeout(stall, 350);
          return;
        }
        stall();
      };
      const nativeControl = () => {
        // Native PiP buttons bypass the custom player. A programmatic
        // pause for buffering must not become a shared pause command.
        if (
          access !== "ready" ||
          v.ended ||
          v.error ||
          peerWaiting ||
          waiting ||
          v.paused !== playing ||
          !isFloating(v)
        )
          return;
        command(v.paused ? "pause" : "play", v.currentTime);
      };
      const ready = () => {
        clearWait();
        // A frozen media element can emit "playing" without advancing.
        if (resuming) return;
        stalledTicks = 0;
        lastPosition = v.currentTime;
        buffer(false);
      };
      const canPlay = () => {
        // On iPhone these events also fire at a frozen frame. Once the
        // host is waiting, only forward motion should release it.
        if (mobileGuest && waiting && playing) return;
        ready();
      };
      const loaded = () => {
        resuming = false;
        if (guest) {
          // Some mobile players only preload metadata until the first tap.
          appliedSeek = undefined;
          if (lastState) follow(lastState);
          if (mobileGuest) resetPosition();
          if (playing && v.readyState < 3) stall();
          else canPlay();
        } else publish();
      };
      const progressed = () => {
        if (
          (resuming || (mobileGuest && waiting && playing)) &&
          !v.paused &&
          !v.seeking &&
          v.currentTime > lastPosition + 0.05
        ) {
          resuming = false;
          ready();
        }
      };
      if (guest) {
        v.addEventListener("timeupdate", progressed);
        checkProgress = () => {
          if (
            access !== "ready" ||
            !playing ||
            (peerWaiting && !waiting) ||
            v.ended ||
            needsTap
          ) {
            resuming = false;
            stalledTicks = 0;
          } else if (
            !v.seeking &&
            !v.paused &&
            v.readyState >= 2 &&
            v.currentTime > lastPosition + 0.05
          ) {
            resuming = false;
            ready();
          } else if (++stalledTicks >= 2) {
            stall();
            // Try waking a stalled decoder once, without reloading the stream.
            if (
              (!mobileGuest ||
                (stalledTicks >= 4 &&
                  bufferedEndAt(v.buffered, v.currentTime) >=
                    v.currentTime + 2)) &&
              !resuming &&
              !v.paused &&
              !v.seeking &&
              !v.error &&
              v.readyState >= 3 &&
              !v.ownerDocument?.hidden &&
              !isFloating(v)
            ) {
              resuming = true;
              starting = undefined;
              v.pause();
              apply();
            }
          }
          lastPosition = v.currentTime;
        };
      }
      const ended = () => {
        if (!guest) {
          playing = false;
          publish();
        }
      };
      v.addEventListener("waiting", onWaiting);
      v.addEventListener("play", nativeControl);
      v.addEventListener("pause", nativeControl);
      v.addEventListener("emptied", stall);
      v.addEventListener("error", stall);
      if (mobileGuest) {
        v.addEventListener("seeked", resetPosition);
        v.addEventListener("progress", checkPreparation);
        v.addEventListener("suspend", checkPreparation);
        v.addEventListener("error", checkPreparation);
      }
      v.addEventListener("canplay", canPlay);
      v.addEventListener("playing", canPlay);
      v.addEventListener("loadedmetadata", loaded);
      v.addEventListener("ended", ended);
      if (!guest) {
        sequence++;
        commandId = 0;
        playing = !v.paused || sequence > 1;
        peerWaiting = true;
        pendingMedia = { type: "media", hash, hasNext: !!onNext };
        send(pendingMedia);
        apply();
        publish();
      } else {
        waiting = v.readyState < 1;
        reportBuffer();
        if (lastState) follow(lastState);
      }
      const detach = () => {
        if (video !== v) return;
        checkProgress = undefined;
        pendingSource = undefined;
        pendingMedia = undefined;
        starting = undefined;
        clearWait();
        v.removeEventListener("waiting", onWaiting);
        v.removeEventListener("play", nativeControl);
        v.removeEventListener("pause", nativeControl);
        v.removeEventListener("timeupdate", progressed);
        v.removeEventListener("emptied", stall);
        v.removeEventListener("error", stall);
        clearTimeout(preparationTimer);
        v.removeEventListener("seeked", resetPosition);
        v.removeEventListener("progress", checkPreparation);
        v.removeEventListener("suspend", checkPreparation);
        v.removeEventListener("error", checkPreparation);
        v.removeEventListener("canplay", canPlay);
        v.removeEventListener("playing", canPlay);
        v.removeEventListener("loadedmetadata", loaded);
        v.removeEventListener("ended", ended);
        v.playbackRate = 1;
        video = undefined;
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
