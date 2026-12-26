"use client";
import { useEffect, useRef, useState } from "react";
import { createPeer } from "@/lib/together-peer";
import { invitationUrl } from "@/lib/together-link";
import {
  startSync,
  type PlaybackAccess,
  type SharedItem,
} from "@/lib/together-sync";

export type Together = ReturnType<typeof useTogether>;
type Pair = ReturnType<typeof createPeer>;
type Sync = ReturnType<typeof startSync>;
type Phase =
  "idle" | "creating" | "ready" | "connecting" | "connected" | "ended";

const connectionErrors = {
  "no-mapping":
    "Os aparelhos não se encontraram e a busca por endereços externos não retornou resultados. Tentem outra rede e criem um novo convite.",
  unreachable:
    "Os aparelhos não conseguiram se alcançar. Deixem o Bitv aberto nas duas telas e tentem um novo convite. Se persistir, troquem de rede.",
  channel:
    "Os aparelhos se encontraram, mas o canal de sincronização não abriu. Criem outro convite com as duas telas ativas.",
};

export function useTogether(invitation?: string) {
  const guest = invitation !== undefined;
  const [phase, setPhase] = useState<Phase>("idle");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [access, setAccess] = useState<PlaybackAccess>("ready");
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
    const leave = (event: PageTransitionEvent) => {
      if (!event.persisted && active.current) end("A sessão foi encerrada.");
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
    setAccess("ready");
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
          current.sync = startSync(
            channel,
            guest,
            setItem,
            setStatus,
            guest && window.matchMedia("(pointer: coarse)").matches,
            setAccess,
          );
          setSync(current.sync);
          setCode("");
          setPhase("connected");
          setError("");
        },
        (reason) => {
          const current = active.current;
          if (!current || current.peer !== peer) return;
          end(
            current.sync
              ? "A sessão terminou. Para assistir juntos de novo, criem outro convite."
              : connectionErrors[reason],
          );
        },
      );
      active.current = { peer };
      const description = await peer.prepare();
      if (active.current?.peer !== peer || active.current.sync) return;
      setCode(
        guest ? description : invitationUrl(location.origin, description),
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
  return {
    guest,
    phase,
    code,
    error,
    status,
    access,
    item,
    sync,
    begin,
    accept,
    end,
  };
}
