import { build } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const out = join(root, "www");
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await Promise.all([
  cp(join(root, "src/index.html"), join(out, "index.html")),
  cp(join(root, "src/app.css"), join(out, "app.css")),
  cp(join(root, "../public/pwa/icon-192.png"), join(out, "icon.png")),
  cp(join(root, "../public/assets/fortuner.webp"), join(out, "fortuner.webp")),
  cp(
    join(root, "../public/assets/geist-latin.woff2"),
    join(out, "geist.woff2"),
  ),
  build({
    entryPoints: [join(root, "src/app.js")],
    outfile: join(out, "app.js"),
    bundle: true,
    format: "esm",
    minify: true,
    target: ["ios15", "chrome110"],
    legalComments: "eof",
  }),
]);
