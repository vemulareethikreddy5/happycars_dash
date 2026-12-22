import { hasTransaction } from "./fleet.mjs";
import { readState, commitCommand } from "./storage.mjs";
import { lookupReceipt } from "./receipts.mjs";
import { can, FleetError } from "./commands.mjs";
import { digest, hex } from "./fingerprint.mjs";
import { MAX_FILE, evidenceType, fileProblem } from "./media-types.mjs";
export async function writeEvidence(
  db,
  store,
  user,
  { space, booking, kind, file, token, paymentId },
) {
  const proof = kind === "Payment screenshot";
  const op = proof ? "paymentProof" : "media";
  if (!can(user.role, op))
    throw new FleetError("Your staff role cannot upload evidence.", 403);
  const mime = evidenceType(file);
  const invalid = fileProblem(file);
  if (invalid) throw new FleetError(invalid);
  if (file.size > MAX_FILE)
    throw new FleetError(
      "Use the resumable video uploader for videos up to 500 MB.",
      413,
    );
  if (
    ![
      "Payment screenshot",
      "Pickup evidence",
      "Return evidence",
      "Signed agreement",
      "Customer document",
      "Pickup fuel range",
    ].includes(kind)
  )
    throw new FleetError("Choose an evidence type.");
  const snap = await readState(db, space);
  if (kind === "Pickup fuel range" && !mime.startsWith("image/"))
    throw new FleetError("Choose a pickup fuel range photo.");
  if (
    !(
      kind === "Customer document" ? snap.state.customers : snap.state.bookings
    ).some((b) => b.id === booking)
  )
    throw new FleetError("Booking unavailable.", 404);
  if (
    proof &&
    (!mime.startsWith("image/") ||
      !hasTransaction(
        snap.state.bookings.find((b) => b.id === booking),
        paymentId,
      ))
  )
    throw new FleetError("Choose an image for a recorded payment.");
  let sha;
  if (typeof crypto.DigestStream === "function") {
    const stream = new crypto.DigestStream("SHA-256");
    await file.stream().pipeTo(stream);
    sha = hex(await stream.digest);
  } else sha = await digest(await file.arrayBuffer());
  const ref =
    token ||
    "legacy-" +
      (await digest(
        JSON.stringify([booking, kind, paymentId, file.name, sha]),
      ));
  const receipt = await lookupReceipt(db, space, user, ref);
  if (receipt.status === "discarded")
    throw new FleetError(
      "This upload was discarded. Select the file again.",
      409,
    );
  const key =
    space + "/" + booking + "/" + (await digest(user.email + "/" + ref));
  const payload = {
    bookingId: booking,
    key,
    kind,
    ...(proof ? { paymentId } : {}),
    name: file.name,
    mime,
    size: file.size,
    sha,
  };
  if (receipt.status !== "confirmed") {
    const stored = await store.put(key, file.stream(), {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: mime },
      customMetadata: { sha },
    });
    if (!stored) {
      const existing = await store.head(key);
      if (existing?.customMetadata?.sha !== sha)
        throw new FleetError(
          "The selected file differs from the pending upload.",
          409,
        );
    }
  }
  try {
    return await commitCommand(db, space, op, payload, user, ref);
  } catch (err) {
    // Keep a file on an ambiguous response: a D1 commit could already reference it.
    if ((await lookupReceipt(db, space, user, ref)).status === "discarded")
      await store.delete(key);
    throw err;
  }
}
export function mediaRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!m || (!m[1] && !m[2])) return false;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start >= size ||
    end < start
  )
    return false;
  return { offset: start, length: end - start + 1 };
}
