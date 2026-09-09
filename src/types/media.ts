export type MediaKind = "channel" | "movie" | "series";
export interface Episode {
  id: string;
  title: string;
  season: number;
  number: number;
  streamUrl: string;
  duration?: number;
  image?: string;
  description?: string;
}
export interface Media {
  id: string;
  providerId?: string;
  kind: MediaKind;
  title: string;
  category: string;
  image?: string;
  backdrop?: string;
  streamUrl?: string;
  description?: string;
  year?: string;
  duration?: number;
  rating?: number;
  genre?: string;
  director?: string;
  cast?: string;
  adult: boolean;
  episodes?: Episode[];
  tvgId?: string;
}
export interface Library {
  items: Media[];
  updatedAt: number;
  sourceId: string;
  mode: "m3u" | "xtream";
  epgUrl?: string;
  // Origin used to build cached URLs, not the account's connection settings.
  providerOrigin?: string;
}
export type SourceConfig =
  | { provider: "core-play"; username: string; password: string; name: string }
  | { provider?: "m3u"; url: string; name: string };
export interface Progress {
  mediaId: string;
  hiddenFromContinue?: boolean;
  episodeId?: string;
  position: number;
  duration: number;
  updatedAt: number;
}
export interface Preferences {
  showAdult: boolean;
  autoplayNext: boolean;
  volume: number;
}
export type Watched = Record<
  string,
  {
    complete: boolean;
    episodes: string[];
    episodePositions?: Record<string, string>;
    updatedAt?: number;
  }
>;
export interface Program {
  title: string;
  description?: string;
  start: number;
  end: number;
}
export interface SavedState {
  config: SourceConfig;
  library: Library;
  favorites: string[];
  progress: Record<string, Progress>;
  watched?: Watched;
  preferences: Preferences;
}
