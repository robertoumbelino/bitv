type FloatingVideo = HTMLVideoElement & {
  autoPictureInPicture?: boolean;
  webkitPresentationMode?: string;
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: "inline" | "picture-in-picture") => void;
};

const pip = "picture-in-picture";

export function isFloating(v: FloatingVideo) {
  return (
    v.ownerDocument?.pictureInPictureElement === v ||
    v.webkitPresentationMode === pip
  );
}

function standard(v: FloatingVideo) {
  return (
    v.ownerDocument.pictureInPictureEnabled &&
    typeof v.requestPictureInPicture === "function"
  );
}

function webkit(v: FloatingVideo) {
  return (
    typeof v.webkitSetPresentationMode === "function" &&
    v.webkitSupportsPresentationMode?.(pip) === true
  );
}

export function supportsFloating(v: FloatingVideo) {
  return (
    isFloating(v) ||
    (v.readyState >= 1 &&
      !v.disablePictureInPicture &&
      (standard(v) || webkit(v)))
  );
}

export async function toggleFloating(v: FloatingVideo) {
  const doc = v.ownerDocument;
  if (doc.pictureInPictureElement === v) return doc.exitPictureInPicture();
  if (v.webkitPresentationMode === pip)
    return v.webkitSetPresentationMode?.("inline");
  if (!supportsFloating(v)) return;
  if (standard(v)) {
    try {
      await v.requestPictureInPicture();
      return;
    } catch (error) {
      if (!(
        error instanceof DOMException &&
        error.name === "NotSupportedError" &&
        webkit(v)
      ))
        throw error;
    }
  }
  v.webkitSetPresentationMode?.(pip);
}

// Let the browser decide when switching apps qualifies. A visibilitychange
// callback can't supply the user gesture required for manual entry.
export function enableAutomaticFloating(v: FloatingVideo) {
  const previous = v.autoPictureInPicture;
  if (previous !== undefined) v.autoPictureInPicture = true;
  const session = v.ownerDocument.defaultView?.navigator.mediaSession;
  const action = "enterpictureinpicture" as MediaSessionAction;
  let registered = false;
  try {
    if (session) {
      session.setActionHandler(action, () => {
        if (!v.paused && !v.ended && !isFloating(v) && supportsFloating(v))
          void toggleFloating(v).catch(() => {});
      });
      registered = true;
    }
  } catch {
    // Media Session may exist without support for this action.
  }
  return () => {
    if (previous !== undefined) v.autoPictureInPicture = previous;
    if (registered) session?.setActionHandler(action, null);
  };
}
