export const MB = 1024 * 1024;
export const MAX_FILE = 35 * MB;
export const MAX_VIDEO = 500 * MB;
export const VIDEO_PART = 4 * MB;
export const VIDEO_KINDS = [
  "Pickup evidence",
  "Return evidence",
  "Customer document",
  "Signed agreement",
];
export const SIZE_HINT =
  "Videos up to 500 MB each · Photos and PDFs up to 35 MB each";
const mimeTypes = new Map(
  Object.entries({
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    heic: "image/heic",
    heif: "image/heif",
    avif: "image/avif",
    mp4: "video/mp4",
    mov: "video/quicktime",
    m4v: "video/mp4",
    webm: "video/webm",
    "3gp": "video/3gpp",
    pdf: "application/pdf",
  }),
);
const allowed = new Set(mimeTypes.values());
export const acceptedFiles = [
  ...allowed,
  "video/x-m4v",
  ".m4v",
  ".mov",
  ".mp4",
  ".webm",
  ".3gp",
].join(",");
export function evidenceType(file) {
  if (file?.type === "video/x-m4v") return "video/mp4";
  if (file?.type === "image/jpg") return "image/jpeg";
  if (allowed.has(file?.type)) return file.type;
  if (file?.type && file.type !== "application/octet-stream") return null;
  return mimeTypes.get(file?.name?.split(".").pop().toLowerCase()) || null;
}

export const isVideo = (mime) => allowed.has(mime) && mime.startsWith("video/");
export const fileLimit = (mime) => (isVideo(mime) ? MAX_VIDEO : MAX_FILE);
export function fileProblem(file, photos = false) {
  const mime = evidenceType(file);
  if (!file?.size) return "Choose a file that isn't empty.";
  if (!mime || (photos && !mime.startsWith("image/")))
    return photos
      ? "Choose a supported photo."
      : "Choose a photo, PDF, MP4, MOV, M4V, WebM or 3GP video.";
  if (file.size > fileLimit(mime))
    return isVideo(mime)
      ? "Each video must be 500 MB or smaller."
      : "Each photo or PDF must be 35 MB or smaller.";
  return "";
}
export function fileSize(bytes) {
  if (!bytes) return "0 MB";
  return bytes >= MB
    ? (bytes / MB).toFixed(bytes % MB ? 1 : 0) + " MB"
    : Math.ceil(bytes / 1024) + " KB";
}
