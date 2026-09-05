"use client";
import { LockKeyhole, Radio, Film, Tv } from "lucide-react";
import { useLibrary } from "@/components/library-context";
import { Brand } from "@/components/brand";
import { ConnectionForm } from "@/components/connection-form";
export function Onboarding() {
  const { connect, loading, error } = useLibrary();
  return (
    <div className="onboarding">
      <header>
        <Brand />
        <span className="quiet-label">UM ESPAÇO PARA O SEU ENTRETENIMENTO</span>
      </header>
      <main className="welcome-content">
        <div className="welcome-eyebrow">
          <span /> TUDO O QUE VOCÊ GOSTA. EM UM SÓ LUGAR.
        </div>
        <h1>
          Sua biblioteca.
          <br />
          <em>Do seu jeito.</em>
        </h1>
        <p>
          Filmes para descobrir. Séries para maratonar.
          <br className="desktop-break" /> Seus canais, ao vivo. Tudo começa com
          a sua playlist.
        </p>
        <ConnectionForm onConnect={connect} loading={loading} error={error} />
        <div className="privacy-note">
          <LockKeyhole size={14} />
          <span>
            Sem criar conta. Sua biblioteca fica salva neste navegador.
          </span>
        </div>
        <div className="welcome-types">
          <span>
            <Radio size={17} /> TV ao vivo
          </span>
          <span>
            <Film size={17} /> Filmes
          </span>
          <span>
            <Tv size={17} /> Séries
          </span>
        </div>
      </main>
      <footer>
        <span>Seu próximo play começa aqui.</span>
        <span>Bitv não fornece conteúdo.</span>
      </footer>
      <div className="welcome-glow" aria-hidden="true" />
      <div className="welcome-lines" aria-hidden="true" />
    </div>
  );
}
