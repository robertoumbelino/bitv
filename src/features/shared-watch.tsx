"use client";
import { Brand } from "@/components/brand";
import { Player } from "@/components/player";
import { Users, LoaderCircle } from "lucide-react";
import { useTogether } from "@/components/use-together";
import { CopyCode } from "@/components/together-controls";
import { useState } from "react";
import { readInvitation } from "@/lib/together-code";
import { readShare } from "@/lib/share";

function PasteInvitation({ onPaste }: { onPaste: (code: string) => void }) {
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const text = String(
          new FormData(event.currentTarget).get("invitation"),
        );
        const code = readInvitation(text);
        if (!code) return setInvalid(true);
        onPaste(code);
      }}
    >
      <label htmlFor="join-link">Convite incompleto</label>
      <p>
        O celular abriu só uma parte do link. Copie o convite inteiro da
        mensagem e cole aqui.
      </p>
      <input
        name="invitation"
        id="join-link"
        placeholder="Cole o convite completo"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        maxLength={32500}
        required
        onChange={() => setInvalid(false)}
      />
      {invalid && (
        <p role="alert">
          Ainda falta parte do convite. Peça para enviarem o link de novo.
        </p>
      )}
      <button className="button primary" style={{ marginTop: 16 }}>
        Continuar
      </button>
    </form>
  );
}

export function SharedWatch({
  hash,
  invitationCode,
}: {
  hash: string;
  invitationCode?: string;
}) {
  const [invitation, setInvitation] = useState(() =>
    invitationCode ? readInvitation(invitationCode) : null,
  );
  const room = useTogether(invitation ?? undefined);
  if (invitationCode !== undefined && !room.item)
    return (
      <main className="duo-lobby">
        <Brand />
        <section className="duo-card">
          <header>
            <Users size={22} />
            <h1>Assistir juntos</h1>
          </header>
          {!invitation ? (
            <PasteInvitation onPaste={setInvitation} />
          ) : (
            room.phase === "idle" && (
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
            )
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
