"use client";

import { useId, useState } from "react";
import Image from "next/image";
import { ArrowRight, Eye, EyeOff, Link2, LoaderCircle } from "lucide-react";
import type { SourceConfig } from "@/types/media";

export function ConnectionForm({
  onConnect,
  loading,
  error,
  submitLabel = "Entrar na minha biblioteca",
  showStatus = true,
}: {
  onConnect: (source: SourceConfig | string) => Promise<void>;
  loading: string;
  error?: string;
  submitLabel?: string;
  showStatus?: boolean;
}) {
  const id = useId();
  const [provider, setProvider] = useState<"m3u" | "core-play">("m3u");
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const ready =
    provider === "m3u" ? !!url.trim() : !!username.trim() && !!password;
  const secretLabel = provider === "m3u" ? "URL" : "senha";
  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || loading) return;
        const source: SourceConfig | string =
          provider === "m3u"
            ? url.trim()
            : {
                provider: "core-play",
                name: "Core Play",
                username: username.trim(),
                password,
              };
        void onConnect(source).catch(() => {});
      }}
    >
      <div
        className="provider-options"
        role="group"
        aria-label="Como você quer conectar?"
      >
        {(
          [
            ["m3u", "Endereço M3U"],
            ["core-play", "Core Play"],
          ] as const
        ).map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={`${id}-provider`}
              value={value}
              checked={provider === value}
              disabled={!!loading}
              onChange={() => {
                setProvider(value);
                setShow(false);
              }}
            />
            {value === "core-play" ? (
              <Image
                src="/providers/core-play.webp"
                alt=""
                width={28}
                height={28}
                className="provider-logo"
              />
            ) : (
              <Link2 size={17} aria-hidden="true" />
            )}
            {label}
          </label>
        ))}
      </div>
      {provider === "core-play" && (
        <>
          <p className="provider-description">
            Entre com seus dados do Core Play.
          </p>
          <label htmlFor={`${id}-username`}>Usuário</label>
          <div className="playlist-field credential-field">
            <input
              id={`${id}-username`}
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Seu usuário"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              disabled={!!loading}
            />
          </div>
        </>
      )}
      <label htmlFor={`${id}-secret`}>
        {provider === "m3u" ? "URL da sua playlist M3U" : "Senha"}
      </label>
      <div className="playlist-field">
        <input
          id={`${id}-secret`}
          key={provider}
          aria-label={provider === "m3u" ? "URL da playlist M3U" : "Senha"}
          name={provider === "m3u" ? "playlist" : "password"}
          type={show ? (provider === "m3u" ? "url" : "text") : "password"}
          autoComplete={provider === "m3u" ? "off" : "current-password"}
          autoCapitalize="none"
          spellCheck={false}
          placeholder={
            provider === "m3u" ? "Cole o endereço da sua playlist" : "Sua senha"
          }
          value={provider === "m3u" ? url : password}
          onChange={(event) =>
            provider === "m3u"
              ? setUrl(event.target.value)
              : setPassword(event.target.value)
          }
          required
          disabled={!!loading}
        />
        <button
          type="button"
          className="icon-button"
          aria-label={`${show ? "Ocultar" : "Mostrar"} ${secretLabel}`}
          onClick={() => setShow(!show)}
          disabled={!!loading}
        >
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
      <button
        type="submit"
        className="button primary connect-button"
        disabled={!!loading || !ready}
      >
        {loading ? (
          <LoaderCircle className="spin" size={20} />
        ) : (
          <>
            {submitLabel} <ArrowRight size={19} />
          </>
        )}
      </button>
      {showStatus && loading && (
        <p className="loading-label" role="status">
          {loading}
          <small>Playlists grandes podem levar alguns instantes.</small>
        </p>
      )}
      {showStatus && error && (
        <div className="inline-error" role="alert">
          {error}
        </div>
      )}
    </form>
  );
}
