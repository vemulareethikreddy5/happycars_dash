import { digest } from "./fingerprint.mjs";
import { runConfirmed, privateJSON } from "./client-requests.mjs";
import {
  evidenceType,
  VIDEO_PART,
  fileProblem,
  isVideo,
  fileSize,
} from "./media-types.mjs";

export function videoCommand(body) {
  return privateJSON("/api/video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const manifests = new WeakMap();
async function manifest(file, progress) {
  const stored = manifests.get(file);
  if (stored) return stored;
  const hashes = [];
  for (let offset = 0; offset < file.size; offset += VIDEO_PART) {
    progress(
      "Checking video · " + Math.floor((offset / file.size) * 100) + "%",
    );
    const part = file.slice(offset, offset + VIDEO_PART);
    hashes.push(await digest(await part.arrayBuffer()));
  }
  manifests.set(file, hashes);
  return hashes;
}
async function retry(send) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send();
    } catch (error) {
      if (
        error.definitive ||
        attempt >= 2 ||
        globalThis.navigator?.onLine === false
      )
        throw error;
      await new Promise((resolve) => setTimeout(resolve, 600 * 2 ** attempt));
    }
  }
}
export async function sendVideo(
  { space, requestScope },
  { file, booking, kind },
  progress = () => {},
) {
  const mime = evidenceType(file);
  const issue = fileProblem(file);
  if (issue || !isVideo(mime)) throw Error(issue || "Select a video.");
  const hashes = await manifest(file, progress);
  const info = {
    space,
    booking,
    kind,
    size: file.size,
    name: file.name,
    mime,
    hashes,
  };
  // A separate opaque reference lets a long video transfer coexist with desk saves.
  const scope = requestScope + "/video/" + (await digest(JSON.stringify(info)));
  progress("Starting video · " + fileSize(file.size));
  return runConfirmed(scope, "video", info, async (token) => {
    const started = await retry(() =>
      videoCommand({ ...info, token, action: "start" }),
    );
    if (started.saved) return started.saved;
    const done = new Set(started.uploaded);
    let confirmed = 0;
    for (let i = 0; i < hashes.length; i++)
      if (done.has(i + 1))
        confirmed += Math.min(VIDEO_PART, file.size - i * VIDEO_PART);
    for (let i = 0; i < hashes.length; i++) {
      if (done.has(i + 1)) continue;
      const chunk = file.slice(i * VIDEO_PART, (i + 1) * VIDEO_PART);
      progress(
        fileSize(confirmed) +
          " of " +
          fileSize(file.size) +
          " saved · " +
          Math.floor((100 * confirmed) / file.size) +
          "%",
      );
      await retry(() =>
        privateJSON("/api/video", {
          method: "POST",
          headers: {
            "Content-Type": "application/octet-stream",
            "X-HC-Space": space,
            "X-HC-Token": token,
            "X-HC-Part": String(i + 1),
          },
          body: chunk,
        }),
      );
      confirmed += chunk.size;
    }
    progress("Video uploaded · confirming on the server…");
    const { saved } = await retry(() =>
      videoCommand({ action: "finish", space, token }),
    );
    if (!saved) throw Error("No receipt for the video.");
    return saved;
  });
}
