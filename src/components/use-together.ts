"use client";
import { useEffect, useRef, useState } from "react";
import { createPeer, invitePrefix } from "@/lib/together-peer";
import { startSync, type SharedItem } from "@/lib/together-sync";

export type Together = ReturnType<typeof useTogether>;
type Pair = ReturnType<typeof createPeer>;
type Sync = ReturnType<typeof startSync>;
type Phase =
  "idle" | "creating" | "ready" | "connecting" | "connected" | "ended";

export function useTogether(invitation?: string) {
  const guest = invitation !== undefined;
  const [phase, setPhase] = useState<Phase>("idle");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [item, setItem] = useState<SharedItem>();
  const [sync, setSync] = useState<Sync>();
  const active = useRef<{ peer: Pair; sync?: Sync } | null>(null);

  function dispose() {
    const current = active.current;
    active.current = null;
    current?.sync?.close();
    current?.peer.close();
  }
  useEffect(() => {
    const leave = () => {
      if (active.current) end("A sessão foi encerrada.");
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      dispose();
    };
  }, []);

  function end(message = "") {
    dispose();
    setPhase(message || guest ? "ended" : "idle");
    setError(message);
    setCode("");
    setStatus("");
    setSync(undefined);
    setItem(undefined);
  }

  async function begin() {
    dispose();
    setPhase("creating");
    setError("");
    setCode("");
    let peer: Pair | undefined;
    try {
      peer = createPeer(
        invitation,
        (channel) => {
          const current = active.current;
          if (!current || current.peer !== peer) return;
          current.sync = startSync(channel, guest, setItem, setStatus);
          setSync(current.sync);
          setCode("");
          setPhase("connected");
          setError("");
        },
        () =>
          end(
            active.current?.sync
              ? "A sessão terminou. Para assistir juntos de novo, criem outro convite."
              : "Não foi possível conectar os dois navegadores. Confira a rede e tente com um novo convite.",
          ),
      );
      active.current = { peer };
      const description = await peer.prepare();
      if (active.current?.peer !== peer || active.current.sync) return;
      setCode(
        guest
          ? description
          : location.origin + "/" + invitePrefix + description,
      );
      setPhase("ready");
    } catch {
      if (peer && active.current?.peer !== peer) return;
      end(
        guest
          ? "Não foi possível entrar. Peça um novo convite."
          : "Não foi possível criar o convite. Confira a conexão e o suporte a WebRTC.",
      );
    }
  }
  async function accept(answer: string) {
    const current = active.current;
    if (!current || guest || phase !== "ready") return;
    setPhase("connecting");
    setError("");
    try {
      await current.peer.accept(answer);
    } catch {
      if (current !== active.current) return;
      setPhase("ready");
      setError("Código inválido. Cole a resposta completa deste convite.");
    }
  }
  return { guest, phase, code, error, status, item, sync, begin, accept, end };
}
