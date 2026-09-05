// Provider preset; credentials are always supplied by the person connecting.
const CORE_PLAY_HOST = "http://cdc22.com";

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
