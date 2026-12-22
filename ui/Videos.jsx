"use client";
import { useState } from "react";
import { Video, Trash2, HardDrive, Search } from "lucide-react";
import { useDesk, Btn, Panel, Empty, Select } from "./core";
import { isVideo, fileSize } from "../lib/media-types.mjs";
import { fmt, customerOf, groupName, carOf } from "../lib/fleet.mjs";
import { videoCommand } from "../lib/video-client.mjs";

export function VideoRow({ m, recordId, description, viewRecord }) {
  const { user, space, accept, sync, notice } = useDesk();
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function remove() {
    if (busy || !confirm) return;
    setBusy(true);
    setError("");
    try {
      const response = await videoCommand({
        action: "delete",
        space,
        bookingId: recordId,
        mediaId: m.id,
        name: m.name,
        kind: m.kind,
        confirm: true,
      });
      accept(response.saved);
      notice("Video deleted · " + fileSize(m.size) + " removed");
    } catch (e) {
      setError(e.message);
      await sync();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="hc-video">
      {viewRecord && (
        <button type="button" className="text-btn" onClick={viewRecord}>
          {description}
        </button>
      )}
      <div className="hc-video-line">
        <span className="hc-video-icon">
          <Video size={19} />
        </span>
        <div className="hc-video-details">
          {m.removing ? (
            <strong>{m.name} · Deletion pending</strong>
          ) : (
            <a
              href={"/api/media?key=" + encodeURIComponent(m.id)}
              target="_blank"
              rel="noreferrer"
            >
              {m.archived ? "Superseded · " : ""}
              {m.name}
            </a>
          )}
          <small>
            {fileSize(m.size)} · {fmt(m.at, "date")} · {m.by}
          </small>
        </div>
        {user.role === "Owner" && !confirm && (
          <button
            type="button"
            className="hc-delete"
            onClick={() => setConfirm(true)}
          >
            <Trash2 size={15} />
            {m.removing ? "Retry deletion" : "Delete video"}
          </button>
        )}
      </div>
      {confirm && (
        <div className="hc-confirm">
          <strong>Permanently delete {m.name}?</strong>
          <p>
            This removes the {fileSize(m.size)} original from private storage
            and future exports. A deletion record remains. Saved PDF copies will
            still contain the video.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <Btn
              disabled={busy}
              onClick={() => {
                setConfirm(false);
                setError("");
              }}
            >
              Cancel
            </Btn>
            <Btn disabled={busy} className="hc-permanent" onClick={remove}>
              {busy ? "Deleting…" : "Delete permanently"}
            </Btn>
          </div>
        </div>
      )}
    </div>
  );
}

export function VideoStorage() {
  const { s, user, go, open } = useDesk();
  const [sort, setSort] = useState("Largest first"),
    [query, setQuery] = useState("");
  if (user.role !== "Owner") return null;
  const all = [...s.bookings, ...s.customers].flatMap((b) =>
    (b.media || [])
      .filter((m) => isVideo(m.mime))
      .map((m) => {
        const customer = m.kind === "Customer document";
        return {
          m,
          recordId: b.id,
          description: customer
            ? b.name + " · Customer document"
            : b.id +
              " · " +
              groupName(carOf(s, b)) +
              " · " +
              customerOf(s, b).name +
              " · " +
              m.kind,
          viewRecord: () =>
            customer
              ? open("customerDetail", { id: b.id })
              : go("booking/" + b.id + "?tab=Inspections"),
        };
      }),
  );
  const shown = all
    .filter((row) =>
      (row.description + " " + row.m.name + " " + row.m.by)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Largest first"
        ? b.m.size - a.m.size
        : (sort === "Oldest first" ? 1 : -1) *
          (Date.parse(a.m.at) - Date.parse(b.m.at)),
    );
  return (
    <Panel
      className="hc-storage"
      title="Video storage"
      sub="Live workspace · Owner only"
    >
      <div className="hc-storage-summary">
        <HardDrive size={22} />
        <b>{fileSize(all.reduce((n, x) => n + x.m.size, 0))}</b>
        <span>
          across {all.length} video{all.length === 1 ? "" : "s"}
        </span>
      </div>
      {all.length ? (
        <>
          <div className="hc-video-filter">
            <div className="search">
              <Search size={17} />
              <input
                aria-label="Search videos"
                placeholder="Booking, customer or file"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <Select
              label="Sort videos"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              options={["Largest first", "Oldest first", "Newest first"]}
            />
          </div>
          {shown.length ? (
            shown.map((row) => <VideoRow key={row.m.id} {...row} />)
          ) : (
            <Empty title="No videos match this search" />
          )}
        </>
      ) : (
        <Empty
          title="No videos stored"
          detail="Booking walkarounds and customer videos will appear here."
        />
      )}
    </Panel>
  );
}
