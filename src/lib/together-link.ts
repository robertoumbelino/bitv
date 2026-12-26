const prefix = "/j/";

export function invitationUrl(origin: string, code: string) {
  return origin + prefix + code;
}

// An empty string opens the paste form. Undefined means a regular app route.
export function invitationFromRoute(path: string, hash: string) {
  if (path.startsWith(prefix) && path.length > prefix.length)
    return path.slice(prefix.length).replace(/\/$/, "");
  if (path === "/j" || path === prefix || hash.startsWith("#together="))
    return hash.replace(/^#(together=)?/, "");
}
