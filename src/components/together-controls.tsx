"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, LoaderCircle, Users, X } from "lucide-react";
import { copyLink } from "./share-button";
import type { Together } from "./use-together";

export function CopyCode({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="button primary"
      type="button"
      onClick={async (event) => {
        if (await copyLink(value, event.currentTarget)) setCopied(true);
        else window.prompt("Copie o texto completo", value);
      }}
    >
      {copied ? <Check size={17} /> : <Copy size={17} />}
      {copied ? "Copiado" : label}
    </button>
  );
}

export function TogetherControls({
  room,
  pause,
}: {
  room: Together;
  pause: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [answer, setAnswer] = useState("");
  const connected = !!room.sync;
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState("");
  useEffect(() => {
    const sync = room.sync;
    if (!open || !sync) return;
    const update = () => setInfo(sync.playbackInfo());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [open, room.sync]);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (room.phase !== "ended") {
      setEnded(false);
      return;
    }
    setEnded(true);
    const timer = setTimeout(() => setEnded(false), 4500);
    return () => clearTimeout(timer);
  }, [room.phase]);
  useEffect(() => {
    if (connected) {
      dialog.current?.close();
      setAnswer("");
    }
  }, [connected]);
  const title = connected ? "Assistindo juntos" : "Assistir juntos";
  return (
    <>
      <button
        type="button"
        className={connected ? "duo-button connected" : "duo-button"}
        aria-label={title}
        title={title}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
          if (room.phase === "idle" || room.phase === "ended") {
            pause();
            void room.begin();
          }
        }}
      >
        <Users size={21} />
        <span>
          {!connected &&
          ["creating", "ready", "connecting"].includes(room.phase)
            ? "Convite pendente"
            : title}
        </span>
      </button>
      {ended && (
        <div className="duo-alert" role="status">
          Sessão encerrada
        </div>
      )}
      <dialog
        className="duo-card"
        ref={dialog}
        aria-label={title}
        onClose={() => {
          setOpen(false);
          setInfo("");
        }}
        onCancel={(e) => {
          e.preventDefault();
          dialog.current?.close();
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <header>
          <Users size={22} />
          <h2>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Fechar"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </header>
        {connected ? (
          <>
            <p>
              Vocês estão conectados. Os dois podem pausar, dar play e mudar a
              posição do vídeo.
            </p>
            {info && <p>{info}</p>}
            <button
              className="button secondary"
              onClick={() => {
                dialog.current?.close();
                room.end();
              }}
            >
              Encerrar sessão
            </button>
          </>
        ) : (
          <>
            {room.phase === "creating" && (
              <p>
                <LoaderCircle size={16} className="spin" /> Preparando o
                convite…
              </p>
            )}
            {room.phase === "ready" && (
              <>
                <p>
                  O convite pode revelar seu IP. Envie só para quem você confia
                  e mantenha esta aba aberta.
                </p>
                <CopyCode value={room.code} label="Copiar convite" />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void room.accept(answer);
                  }}
                >
                  <label htmlFor="duo-answer">Código de resposta</label>
                  <input
                    id="duo-answer"
                    autoCapitalize="off"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Cole o código que recebeu"
                    maxLength={32000}
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                  />
                  <p>
                    Ao conectar, a outra pessoa recebe o endereço do vídeo, que
                    pode conter seu usuário e senha. Conecte só com quem você
                    confia.
                  </p>
                  <button className="button primary" disabled={!answer.trim()}>
                    Conectar
                  </button>
                </form>
              </>
            )}
            {room.phase === "connecting" && (
              <p>
                <LoaderCircle className="spin" size={16} /> Tentando conectar
                por até 90 segundos. Quem enviou o código pode voltar ao Bitv
                agora.
              </p>
            )}
            {room.error && <p role="alert">{room.error}</p>}
            {room.phase === "ended" ? (
              <button
                className="button primary"
                onClick={() => {
                  pause();
                  setAnswer("");
                  void room.begin();
                }}
              >
                Criar novo convite
              </button>
            ) : (
              <button
                className="duo-cancel"
                onClick={() => {
                  dialog.current?.close();
                  setAnswer("");
                  room.end();
                }}
              >
                Cancelar convite
              </button>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
