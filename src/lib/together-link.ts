export function invitationUrl(origin: string, code: string) {
  // Apple's link detector drops long unbroken tokens, even after a slash.
  // Keep the groups in the fragment so the hosting service never gets the SDP.
  const grouped = code.replace(/.{96}(?=.)/g, "$&-");
  return origin + "/j#" + grouped;
}

// An empty string opens the paste form. Undefined means a regular app route.
export function invitationFromRoute(path: string, hash: string) {
  if (path.startsWith("/j/") && path.length > 3)
    return path.slice(3).replace(/\/$/, "");
  if (path === "/j" || path === "/j/" || hash.startsWith("#together="))
    return hash.replace(/^#(together=)?/, "");
}
