"use client";
import { useState, useRef } from "react";
import { Camera, Video, FileText, Upload } from "lucide-react";
import { saveAndUpload } from "../lib/upload-batch.mjs";
export { documentJobs, proofJobs } from "../lib/upload-batch.mjs";
import { useDesk } from "./core";
import { privateJSON, runConfirmed } from "../lib/client-requests.mjs";
import { VideoRow } from "./Videos";
import { sendVideo } from "../lib/video-client.mjs";
import { digest } from "../lib/fingerprint.mjs";
import {
  isVideo,
  fileSize,
  fileProblem,
  SIZE_HINT,
  evidenceType,
  acceptedFiles,
} from "../lib/media-types.mjs";

async function uploadOne(
  { space, requestScope, accept },
  { file, booking, kind, paymentId = "" },
  progress,
) {
  if (isVideo(evidenceType(file))) {
    accept(
      await sendVideo(
        { space, requestScope },
        { file, booking, kind },
        progress,
      ),
    );
    return;
  }
  const sha = await digest(await file.arrayBuffer());
  const identity = {
    booking,
    kind,
    paymentId,
    name: file.name,
    sha,
  };
  const data = await runConfirmed(
    requestScope,
    "media",
    identity,
    async (token) => {
      const body = new FormData();
      for (const [k, v] of Object.entries({
        space,
        booking,
        kind,
        paymentId,
        file,
        token,
      }))
        body.set(k, v);
      return privateJSON("/api/media", { method: "POST", body });
    },
  );
  accept(data);
}
const mediaUrl = (key) => "/api/media?key=" + encodeURIComponent(key);
export function Attachments({ b, kind, allow = false, paymentId = "" }) {
  const { space, accept, notice, requestScope } = useDesk();
  const [progress, setProgress] = useState(""),
    [err, setErr] = useState(""),
    [saved, setSaved] = useState(0),
    [retry, setRetry] = useState(false),
    [retryFile, setRetryFile] = useState(null);
  const queue = useRef([]),
    running = useRef(false);
  async function upload(files) {
    if (running.current) return;
    setRetry(false);
    if (files) {
      const issue = files
        .map((file) =>
          fileProblem(file, !!paymentId || kind === "Pickup fuel range"),
        )
        .find(Boolean);
      if (issue) {
        setErr(issue);
        return;
      }
      queue.current = files;
      setSaved(0);
    }
    running.current = true;
    setErr("");
    try {
      while (queue.current.length) {
        const file = queue.current[0];
        setProgress("Uploading " + file.name + "…");
        await uploadOne(
          { space, requestScope, accept },
          { booking: b.id, kind, paymentId, file },
          (message) => setProgress(file.name + " · " + message),
        );
        queue.current.shift();
        setSaved((n) => n + 1);
      }
      notice("Evidence saved");
    } catch (e) {
      setRetryFile(queue.current[0]);
      setRetry(!e.definitive);
      setErr(
        !e.definitive && isVideo(evidenceType(queue.current[0]))
          ? "Upload interrupted. Resume here, or select the same video again on this device."
          : e.message,
      );
    } finally {
      running.current = false;
      setProgress("");
    }
  }
  function picker(label, Icon, acceptTypes, capture) {
    return (
      <label className="upload">
        <Icon size={15} />
        {label}
        <input
          aria-label={label}
          type="file"
          capture={capture}
          multiple={!capture}
          disabled={!!progress}
          accept={acceptTypes}
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            e.target.value = "";
            if (files.length) upload(files);
          }}
        />
      </label>
    );
  }
  const rows = (b.media || []).filter(
    (m) => m.kind === kind && (!paymentId || m.paymentId === paymentId),
  );
  return (
    <div className="attachments">
      <div className="evidence-title">
        <Camera size={16} />
        <b>
          {kind === "Pickup fuel range"
            ? "Pickup fuel range photo (optional)"
            : kind === "Customer document"
              ? "Customer documents"
              : kind}
        </b>
      </div>
      {rows
        .filter((m) => isVideo(m.mime))
        .map((m) => (
          <VideoRow key={m.id} m={m} recordId={b.id} />
        ))}
      {rows.some((m) => !isVideo(m.mime)) ? (
        <div className="media-grid">
          {rows
            .filter((m) => !isVideo(m.mime))
            .map((m) => (
              <a
                key={m.id}
                href={mediaUrl(m.id)}
                target="_blank"
                rel="noreferrer"
              >
                {m.mime.startsWith("image/") ? (
                  <img loading="lazy" src={mediaUrl(m.id)} alt={m.name} />
                ) : (
                  <FileText size={22} />
                )}
                <b>
                  {m.archived ? "Superseded · " : ""}
                  {m.name}
                </b>
                <small>
                  {fmt(m.at)} · {m.by}
                </small>
              </a>
            ))}
        </div>
      ) : !rows.length ? (
        <small>No files attached</small>
      ) : null}
      {allow && !paymentId && kind !== "Pickup fuel range" && (
        <small>{SIZE_HINT}</small>
      )}
      {allow && (
        <div className="capture-tools">
          {picker("Take photo", Camera, "image/*", "environment")}
          {![
            "Signed agreement",
            "Pickup fuel range",
            "Customer document",
          ].includes(kind) &&
            !paymentId &&
            picker("Record video", Video, "video/*", "environment")}
          {picker(
            paymentId ? "Attach screenshot" : "Attach files",
            Upload,
            paymentId || kind === "Pickup fuel range"
              ? "image/*"
              : acceptedFiles,
          )}
        </div>
      )}
      {(progress || saved > 0) && (
        <small role="status">
          {saved} file{saved === 1 ? "" : "s"} confirmed
          {progress ? " · " + progress : ""}
        </small>
      )}
      {err && retry && !progress && (
        <button type="button" className="text-btn" onClick={() => upload()}>
          {isVideo(evidenceType(retryFile))
            ? "Resume video upload"
            : "Retry remaining files"}
        </button>
      )}
      {err && (
        <p role="alert" className="form-error">
          {err}
        </p>
      )}
    </div>
  );
}

export function FilePicker({
  files = [],
  onChange,
  photos = false,
  label = "Customer documents (optional)",
}) {
  const [error, setError] = useState("");
  function choose(e) {
    const added = Array.from(e.target.files || []);
    e.target.value = "";
    const issue = added.map((f) => fileProblem(f, photos)).find(Boolean);
    if (issue) {
      setError(issue);
      return;
    }
    setError("");
    onChange([...files, ...added]);
  }
  return (
    <div className="hc-files wide">
      <b>{label}</b>
      <div className="capture-tools">
        <label className="upload">
          <Camera size={16} />
          Take photo
          <input
            aria-label={label + " · camera"}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={choose}
          />
        </label>
        <label className="upload">
          <Upload size={16} />
          {photos ? "Choose screenshot or photo" : "Choose files"}
          <input
            aria-label={label + " · choose files"}
            type="file"
            multiple
            accept={photos ? "image/*" : acceptedFiles}
            onChange={choose}
          />
        </label>
      </div>
      {files.map((f, i) => (
        <div className="hc-file" key={i}>
          <span>
            {f.name} · {fileSize(f.size)}
          </span>
          <button
            className="text-btn"
            type="button"
            onClick={() => onChange(files.filter((_, j) => i !== j))}
          >
            Remove
          </button>
        </div>
      ))}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <small>
        {photos ? "Photos up to 35 MB each" : SIZE_HINT} · uploaded when saved
      </small>
    </div>
  );
}
export function useFileQueue() {
  const desk = useDesk(),
    pending = useRef(null),
    [status, setStatus] = useState("");
  function commit(save, build) {
    return saveAndUpload(
      pending,
      save,
      build,
      (job, progress) => uploadOne(desk, job, progress),
      setStatus,
    );
  }
  return { commit, status };
}
