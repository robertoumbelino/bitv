"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/lib/navigation";
import {
  ArrowUpRight,
  Check,
  Database,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useLibrary } from "@/components/library-context";
import { ConnectionForm } from "@/components/connection-form";
export function Settings() {
  const {
      config,
      library,
      preferences,
      setPreferences,
      refresh,
      connect,
      clear,
      loading,
      error,
      syncError,
      notify,
    } = useLibrary(),
    router = useRouter();
  const [changing, setChanging] = useState(false),
    [confirming, setConfirming] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelRemoval = () => {
    // Close before unmounting so the browser returns focus to the trigger.
    dialog.current?.close();
    setConfirming(false);
  };
  useEffect(() => {
    if (!confirming) return;
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, [confirming]);
  return (
    <div className="page-container settings-page">
      <div className="page-eyebrow">CONFIGURAÇÕES</div>
      <h1 className="page-title">Seu espaço, suas escolhas.</h1>
      <p className="page-description">
        Cuide da sua biblioteca e deixe tudo do seu jeito.
      </p>
      <section className="settings-card">
        <div className="settings-heading">
          <span className="settings-icon">
            <Database size={23} />
          </span>
          <div>
            <h2>Sua biblioteca</h2>
            <p>{config?.name}</p>
          </div>
          <span className="connected-label">
            <Check size={13} /> Conectada
          </span>
        </div>
        <div className="library-summary">
          {(
            [
              ["channel", "Canais"],
              ["movie", "Filmes"],
              ["series", "Séries"],
            ] as const
          ).map(([kind, label]) => (
            <div key={kind}>
              <strong>
                {library?.items
                  .filter((i) => i.kind === kind)
                  .length.toLocaleString("pt-BR")}
              </strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <p className="sync-time">
          Última atualização:{" "}
          {library &&
            new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "medium",
              timeStyle: "short",
            }).format(library.updatedAt)}
        </p>
        <p className="sync-time">
          Atualização automática a cada 6 horas, em segundo plano.
        </p>
        <div className="settings-actions">
          <button
            className="button secondary"
            disabled={!!loading}
            onClick={() => void refresh().catch(() => {})}
          >
            {loading ? (
              <LoaderCircle className="spin" size={17} />
            ) : (
              <RefreshCw size={17} />
            )}{" "}
            Atualizar biblioteca
          </button>
          <button
            className="text-button"
            disabled={!!loading}
            onClick={() => setChanging(!changing)}
          >
            Trocar playlist <ArrowUpRight size={17} />
          </button>
        </div>
        {changing && (
          <div className="change-form">
            <p>
              Ao conectar outra playlist, a lista e o histórico da biblioteca
              anterior serão removidos deste navegador.
            </p>
            <ConnectionForm
              onConnect={async (source) => {
                await connect(source);
                setChanging(false);
                router.push("/");
              }}
              loading={loading}
              submitLabel="Conectar playlist"
              showStatus={false}
            />
          </div>
        )}
        {loading && (
          <p className="subtle-status" role="status">
            {loading}
          </p>
        )}
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        {syncError && (
          <p className="subtle-status" role="status">
            {syncError}
          </p>
        )}
      </section>
      <section className="settings-card">
        <h2>Na hora de assistir</h2>
        <label className="setting-row">
          <div>
            <strong>Próximo episódio automático</strong>
            <p>Continue a história quando o episódio terminar.</p>
          </div>
          <input
            role="switch"
            aria-label="Próximo episódio automático"
            type="checkbox"
            checked={preferences.autoplayNext}
            onChange={(e) =>
              setPreferences({ ...preferences, autoplayNext: e.target.checked })
            }
          />
        </label>
        <label className="setting-row">
          <div>
            <strong>Mostrar categorias adultas</strong>
            <p>Inclui esses conteúdos nos catálogos e na busca.</p>
          </div>
          <input
            role="switch"
            aria-label="Mostrar categorias adultas"
            type="checkbox"
            checked={preferences.showAdult}
            onChange={(e) =>
              setPreferences({ ...preferences, showAdult: e.target.checked })
            }
          />
        </label>
      </section>
      <section className="settings-card">
        <div className="settings-heading">
          <span className="settings-icon">
            <ShieldCheck size={24} />
          </span>
          <div>
            <h2>Privacidade, por padrão.</h2>
            <p>Sem conta. Sem sincronização em nuvem.</p>
          </div>
        </div>
        <p className="privacy-explanation">
          <LockKeyhole size={16} /> Playlist, favoritos e progresso ficam neste
          navegador. Para carregar seu conteúdo, o navegador se conecta
          diretamente ao provedor da sua playlist.
        </p>
        <button
          className="danger-button"
          disabled={!!loading}
          onClick={() => setConfirming(true)}
        >
          <Trash2 size={17} /> Remover playlist e limpar dados locais
        </button>
      </section>
      {confirming && (
        <dialog
          ref={dialog}
          className="confirm-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="clear-title"
          aria-describedby="clear-description"
          onCancel={cancelRemoval}
        >
          <Trash2 size={26} />
          <h2 id="clear-title">Remover sua biblioteca?</h2>
          <p id="clear-description">
            A playlist, os favoritos e o histórico serão apagados deste
            navegador. Você poderá conectar uma playlist novamente.
          </p>
          <div>
            <button
              autoFocus
              className="button secondary"
              onClick={cancelRemoval}
            >
              Cancelar
            </button>
            <button
              className="button danger"
              disabled={!!loading}
              onClick={() =>
                void clear()
                  .then(() => router.push("/"))
                  .catch(() =>
                    notify(
                      "Não foi possível limpar os dados. Tente novamente.",
                    ),
                  )
              }
            >
              Remover e limpar
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
