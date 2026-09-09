import type { SourceConfig } from "@/types/media";
import { stableId } from "./media";

// Future host changes only need to update this value and publish the app.
export const CORE_PLAY_HOST = "http://aze11.com";
const LEGACY_CORE_PLAY_HOST = "http://cdc22.com";
// Recognizes URL-only settings saved before provider-based accounts existed.
const CORE_PLAY_ORIGINS = [
  LEGACY_CORE_PLAY_HOST,
  "http://aze11.com",
  CORE_PLAY_HOST,
];

function replaceOrigin(input: string, from: string, to: string): string {
  try {
    const url = new URL(input);
    if (url.origin !== from) return input;
    const target = new URL(to);
    url.protocol = target.protocol;
    url.host = target.host;
    url.port = target.port;
    return url.href;
  } catch {
    return input;
  }
}

export function migrateCorePlayUrl(
  input: string,
  previousOrigin?: string,
): string {
  for (const origin of previousOrigin
    ? [previousOrigin, ...CORE_PLAY_ORIGINS]
    : CORE_PLAY_ORIGINS) {
    const next = replaceOrigin(input, origin, CORE_PLAY_HOST);
    if (next !== input) return next;
  }
  return input;
}

// Keep URL-derived library and M3U IDs stable across the provider's host move.
export function corePlayIdentityUrl(input: string): string {
  for (const origin of CORE_PLAY_ORIGINS) {
    const next = replaceOrigin(input, origin, LEGACY_CORE_PLAY_HOST);
    if (next !== input) return next;
  }
  return input;
}

export function sourceUrl(config: SourceConfig): string {
  return config.provider === "core-play"
    ? corePlayPlaylistUrl(config.username, config.password)
    : config.url;
}

export function sourceIdentity(config: SourceConfig): string {
  return stableId(
    config.provider === "core-play"
      ? JSON.stringify([config.provider, config.username, config.password])
      : config.url,
  );
}

export function normalizeSourceConfig(
  input: SourceConfig | string,
): SourceConfig {
  const config =
    typeof input === "string"
      ? { url: input.trim(), name: new URL(input.trim()).hostname }
      : input;
  if (config.provider === "core-play")
    return {
      provider: "core-play",
      name: "Core Play",
      username: config.username.trim(),
      password: config.password,
    };
  // Explicit custom playlists retain their path, parameters and provider choice.
  if (config.provider === "m3u") return config;
  try {
    const url = new URL(config.url);
    const username = url.searchParams.get("username");
    const password = url.searchParams.get("password");
    if (
      CORE_PLAY_ORIGINS.includes(url.origin) &&
      url.pathname === "/get.php" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      username &&
      password &&
      url.searchParams.get("type") === "m3u_plus" &&
      url.searchParams.get("output") === "hls" &&
      [...url.searchParams].length === 4
    )
      return { provider: "core-play", name: "Core Play", username, password };
  } catch {}
  return config;
}

export function corePlayPlaylistUrl(
  username: string,
  password: string,
): string {
  const url = new URL("/get.php", CORE_PLAY_HOST);
  url.search = new URLSearchParams({
    username: username.trim(),
    password,
    type: "m3u_plus",
    output: "hls",
  }).toString();
  return url.href;
}
