import { can, FleetError, requireValue } from "./commands.mjs";
import { commitCommand, readState } from "./storage.mjs";
import { commandKey, lookupReceipt } from "./receipts.mjs";
import { digest } from "./fingerprint.mjs";
import { VIDEO_KINDS, VIDEO_PART, MAX_VIDEO, isVideo } from "./media-types.mjs";
import {
  mongoGetVideoSession,
  mongoDeleteVideoSession,
  mongoInsertVideoSession,
  mongoDeleteExpiredVideoSessions,
  mongoUpdateVideoPart,
} from "./db-mongo-client.mjs";

const maxAge = 6 * 86400000;

function authorize(user, space, token) {
  if (!can(user.role, "media"))
    throw new FleetError("Your role cannot upload videos.", 403);
  if (typeof token !== "string" || !/^[a-zA-Z0-9-]{16,100}$/.test(token))
    throw new FleetError("Invalid upload reference.");
  return commandKey(space, user, token);
}
async function session(db, space, ref) {
  if (db?.isMongo) return mongoGetVideoSession(db, space, ref);
  const row = await db
    .prepare(
      "SELECT upload_id, manifest, parts, started FROM fleet_video_uploads WHERE space=? AND token=?",
    )
    .bind(space, ref)
    .first();
  if (!row) return null;
  return {
    uploadId: row.upload_id,
    ...JSON.parse(row.manifest),
    parts: JSON.parse(row.parts),
    started: row.started,
  };
}
async function forget(db, space, ref, uploadId) {
  if (db?.isMongo) return mongoDeleteVideoSession(db, space, ref, uploadId);
  await db
    .prepare(
      "DELETE FROM fleet_video_uploads WHERE space=? AND token=? AND upload_id=?",
    )
    .bind(space, ref, uploadId)
    .run();
}
async function checkResult(db, space, user, token) {
  const receipt = await lookupReceipt(db, space, user, token);
  if (receipt.status === "discarded")
    throw new FleetError(
      "This upload was discarded. Select the video again.",
      409,
    );
  return receipt.status === "confirmed";
}
function matches(obj, payload) {
  return (
    obj && obj.size === payload.size && obj.customMetadata?.sha === payload.sha
  );
}
async function publish(db, space, user, token, payload, row) {
  const result = await commitCommand(db, space, "media", payload, user, token);
  if (row)
    await forget(db, space, commandKey(space, user, token), row.uploadId);
  return { saved: result };
}
export async function startVideo(
  db,
  bucket,
  user,
  { space, token, booking, kind, size, mime, name, hashes },
) {
  const ref = authorize(user, space, token);
  requireValue(
    isVideo(mime) && VIDEO_KINDS.includes(kind),
    "Choose a supported video and attachment type.",
  );
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_VIDEO)
    throw new FleetError("Each video must be 500 MB or smaller.", 413);
  requireValue(
    typeof name === "string" && name.trim() && name.length <= 512,
    "Choose a named video file.",
  );
  requireValue(
    Array.isArray(hashes) &&
      hashes.length === Math.ceil(size / VIDEO_PART) &&
      hashes.every((v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v)),
    "Invalid video parts.",
  );
  const { state } = await readState(db, space);
  const list = kind === "Customer document" ? state.customers : state.bookings;
  requireValue(
    list.some((b) => b.id === booking),
    "Choose an existing customer or booking.",
  );
  const sha = await digest(
    JSON.stringify([booking, kind, mime, name, size, hashes]),
  );
  const key =
    space + "/" + booking + "/v-" + (await digest(user.email + "/" + token));
  const payload = { bookingId: booking, key, kind, name, mime, size, sha };
  let row = await session(db, space, ref);
  if (await checkResult(db, space, user, token))
    return publish(db, space, user, token, payload, row);
  if (row && row.payload.sha !== sha)
    throw new FleetError("This reference belongs to a different video.", 409);
  // A crash between completing R2 and updating D1 must not require uploading again.
  const file = await bucket.head(key);
  if (file) {
    if (!matches(file, payload))
      throw new FleetError(
        "The saved video does not match. Please reselect the original.",
        409,
      );
    return publish(db, space, user, token, payload, row);
  }
  if (row && row.started < Date.now() - maxAge) {
    await bucket
      .resumeMultipartUpload(key, row.uploadId)
      .abort()
      .catch(() => {});
    await forget(db, space, ref, row.uploadId);
    row = null;
  }
  if (!row) {
    // A private receipt row stores only progress and the exact part manifest.
    const upload = await bucket.createMultipartUpload(key, {
      httpMetadata: { contentType: mime },
      customMetadata: { sha },
    });
    let created;
    try {
      created = db?.isMongo
        ? {
            meta: await mongoInsertVideoSession(
              db,
              space,
              ref,
              upload.uploadId,
              { payload, hashes },
              Date.now(),
            ),
          }
        : await db
            .prepare(
              "INSERT OR IGNORE INTO fleet_video_uploads (space,token,upload_id,manifest,parts,started) VALUES(?,?,?,?,?,?)",
            )
            .bind(
              space,
              ref,
              upload.uploadId,
              JSON.stringify({ payload, hashes }),
              "{}",
              Date.now(),
            )
            .run();
    } catch (e) {
      await upload.abort().catch(() => {});
      throw e;
    }
    if (!created.meta.changes) await upload.abort().catch(() => {});
    row = await session(db, space, ref);
    if (!row || row.payload.sha !== sha)
      throw new FleetError(
        "This video has changed. Please reopen the record.",
        409,
      );
    // R2 expires abandoned multipart data separately. Remove obsolete progress rows.
    if (db?.isMongo) {
      await mongoDeleteExpiredVideoSessions(db, Date.now() - 7 * 86400000);
    } else {
      await db
        .prepare("DELETE FROM fleet_video_uploads WHERE started < ?")
        .bind(Date.now() - 7 * 86400000)
        .run();
    }
  }
  return { uploaded: Object.values(row.parts).map((p) => p.partNumber) };
}
export async function boundedBytes(req, limit) {
  const declared = req.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > limit)
  )
    throw new FleetError("Request exceeds the permitted size.", 413);
  const reader = req.body?.getReader();
  if (!reader) throw new FleetError("Missing upload body.");
  const bytes = new Uint8Array(declared === null ? limit : Number(declared));
  let used = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (used + value.length > bytes.length) {
      await reader.cancel();
      throw new FleetError("Request exceeds the permitted size.", 413);
    }
    bytes.set(value, used);
    used += value.length;
  }
  return bytes.subarray(0, used);
}
function looksLikeVideo(bytes, mime) {
  if (mime === "video/webm")
    return (
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    );
  const atom = new TextDecoder().decode(bytes.subarray(4, 8));
  return [
    "ftyp",
    "moov",
    "mdat",
    "free",
    "wide",
    "skip",
    "pnot",
    "uuid",
  ].includes(atom);
}
export async function uploadVideoPart(db, bucket, user, request) {
  const space = request.headers.get("x-hc-space"),
    token = request.headers.get("x-hc-token");
  const partNumber = Number(request.headers.get("x-hc-part")),
    ref = authorize(user, space, token);
  const row = await session(db, space, ref);
  if (!row) throw new FleetError("Reopen the video upload to resume.", 409);
  requireValue(
    Number.isInteger(partNumber) &&
      partNumber > 0 &&
      partNumber <= row.hashes.length,
    "Unknown video part.",
  );
  const offset = (partNumber - 1) * VIDEO_PART;
  const expected = Math.min(VIDEO_PART, row.payload.size - offset);
  const bytes = await boundedBytes(request, expected);
  if (
    bytes.length !== expected ||
    (await digest(bytes)) !== row.hashes[partNumber - 1]
  )
    throw new FleetError(
      "This part differs from the selected video. Select the original.",
      400,
    );
  if (partNumber === 1 && !looksLikeVideo(bytes, row.payload.mime))
    throw new FleetError("The selected file is not a supported video.", 415);
  if (row.parts["p" + partNumber]) return { partNumber };
  const upload = bucket.resumeMultipartUpload(row.payload.key, row.uploadId);
  const stored = await upload.uploadPart(partNumber, bytes);
  const result = db?.isMongo
    ? {
        meta: await mongoUpdateVideoPart(
          db,
          space,
          ref,
          row.uploadId,
          partNumber,
          { partNumber, etag: stored.etag },
        ),
      }
    : await db
        .prepare(
          "UPDATE fleet_video_uploads SET parts=json_set(parts,?,json(?)) WHERE space=? AND token=? AND upload_id=?",
        )
        .bind(
          "$.p" + partNumber,
          JSON.stringify({ partNumber, etag: stored.etag }),
          space,
          ref,
          row.uploadId,
        )
        .run();
  if (!result.meta.changes)
    throw new FleetError("Check the latest video upload status.", 503);
  return { partNumber };
}
export async function finishVideo(db, bucket, user, { space, token }) {
  const ref = authorize(user, space, token);
  if (await checkResult(db, space, user, token)) {
    const result = await lookupReceipt(db, space, user, token);
    if (result.operation !== "media")
      throw new FleetError("This reference belongs to another operation.", 409);
    return { saved: { ...(await readState(db, space)), result } };
  }
  const row = await session(db, space, ref);
  if (!row)
    throw new FleetError("Select the video again to begin uploading.", 409);
  const { payload, hashes, parts, uploadId } = row;
  const uploaded = hashes.map((_, i) => parts["p" + (i + 1)]);
  if (uploaded.some((p) => !p))
    throw new FleetError(
      "Video is incomplete. Retry the remaining parts.",
      409,
    );
  let obj = await bucket.head(payload.key);
  if (!obj) {
    const upload = bucket.resumeMultipartUpload(payload.key, uploadId);
    try {
      await upload.complete(uploaded);
    } catch (e) {
      // Another completion request may have won the race.
      if (!(await bucket.head(payload.key))) throw e;
    }
    obj = await bucket.head(payload.key);
  }
  if (!matches(obj, payload))
    throw new FleetError(
      "The stored video size or identity did not match. Retry the upload.",
      503,
    );
  return publish(db, space, user, token, payload, row);
}

// A marker in the same record makes an interrupted removal visible and retryable.
// Both saves and the R2 delete are idempotent. Only the completed step writes the audit.
export async function removeVideo(
  db,
  bucket,
  user,
  { space, mediaId, bookingId, kind, name, confirm },
) {
  if (user.role !== "Owner")
    throw new FleetError("Only the owner can delete a video.", 403);
  requireValue(
    confirm === true &&
      typeof mediaId === "string" &&
      mediaId.length < 300 &&
      mediaId.startsWith(space + "/" + bookingId + "/"),
    "Confirm the video to delete.",
  );
  const payload = { mediaId, bookingId, kind, name };
  const id = await digest(mediaId);
  const marked = await commitCommand(
    db,
    space,
    "beginVideoRemoval",
    payload,
    user,
    "remove-video-" + id,
  );
  const list =
    kind === "Customer document"
      ? marked.state.customers
      : marked.state.bookings;
  const item = list
    .find((x) => x.id === bookingId)
    ?.media?.find((m) => m.id === mediaId);
  if (item) {
    requireValue(
      item.removing && isVideo(item.mime),
      "Only marked videos may be deleted.",
    );
    try {
      await bucket.delete(item.id);
    } catch {
      throw new FleetError(
        "Storage did not confirm deletion. Retry deleting this video.",
        503,
      );
    }
  }
  return {
    saved: await commitCommand(
      db,
      space,
      "deleteVideo",
      payload,
      user,
      "removed-video-" + id,
    ),
  };
}
