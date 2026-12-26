"use client";
import { Brand } from "@/components/brand";
import { Player } from "@/components/player";
import { Users, LoaderCircle } from "lucide-react";
import { useTogether } from "@/components/use-together";
import { CopyCode } from "@/components/together-controls";
import { invitePrefix } from "@/lib/together-peer";
import { readShare } from "@/lib/share";

export function SharedWatch({ hash }: { hash: string }) {
  const room = useTogether(
    hash.startsWith(invitePrefix) ? hash.slice(invitePrefix.length) : undefined,
  );
  if (room.guest && !room.item)
    return (
      <main className="duo-lobby">
        <Brand />
        <section className="duo-card">
          <header>
            <Users size={22} />
            <h1>Assistir juntos</h1>
          </header>
          {room.phase === "idle" && (
            <>
              <p>
                Você recebeu um convite para assistir em dupla. Os dois vão
                poder controlar a reprodução.
              </p>
              <p>
                A conexão é direta e pode revelar seu endereço IP. Entre só se
                conhecer quem enviou o convite.
              </p>
              <button className="button primary" onClick={room.begin}>
                Aceitar convite
              </button>
            </>
          )}
          {room.phase === "creating" && (
            <p>
              <LoaderCircle size={16} className="spin" /> Preparando a conexão…
            </p>
          )}
          {room.phase === "ready" && (
            <>
              <p>
                Envie o código para quem te convidou e deixe esta aba aberta. O
                vídeo vai aparecer aqui quando a pessoa conectar.
              </p>
              <CopyCode label="Copiar código de resposta" value={room.code} />
              <p role="status">
                <LoaderCircle size={16} className="spin" /> Aguardando a
                conexão…
              </p>
            </>
          )}
          {room.phase === "connected" && <p>Recebendo o vídeo…</p>}
          {room.phase === "ended" && (
            <p role="status">{room.error || "Sessão encerrada."}</p>
          )}
          {(room.phase === "ready" || room.phase === "creating") && (
            <button className="duo-cancel" onClick={() => room.end()}>
              Cancelar
            </button>
          )}
        </section>
      </main>
    );
  const shared = room.item ?? readShare(hash);
  if (!shared)
    return (
      <main className="empty-state">
        <Brand />
        <h1>Link de compartilhamento inválido.</h1>
        <p>Peça a quem enviou para copiar o link completo de novo.</p>
      </main>
    );
  const { media, episode } = shared;
  return (
    <main className="page-container watch-page shared-watch">
      <header>
        <Brand />
      </header>
      <Player
        key={room.item?.sequence}
        media={media}
        episode={episode}
        room={room}
        onNext={room.item?.hasNext ? room.sync?.next : undefined}
      />
      <div className="watch-description">
        <div>
          <div className="page-eyebrow">
            {episode
              ? `TEMPORADA ${episode.season} · EPISÓDIO ${episode.number}`
              : media.kind === "channel"
                ? "TV AO VIVO"
                : "FILME"}
          </div>
          <h1>{media.title}</h1>
          {episode && <h2>{episode.title}</h2>}
        </div>
      </div>
    </main>
  );
}
