import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor } from "@capacitor/core";
import {
  SITE_ORIGIN,
  acceptCallback,
  startAddress,
} from "../../lib/mobile-links.mjs";
import { bill, money } from "../../lib/fleet.mjs";
const status = document.querySelector("#status");
const pendingKey = "hc-mobile-handoff";
let opening = false;
async function openBrowser(url) {
  await Browser.open({
    url,
    toolbarColor: "#F8C907",
    presentationStyle: "fullscreen",
  });
}
function deskUrl(task, workspace) {
  const url = new URL("/mobile/open", SITE_ORIGIN);
  url.search = new URLSearchParams({ task, space: workspace }).toString();
  return url.href;
}
async function openTask(task) {
  if (opening) return;
  opening = true;
  try {
    if (!navigator.onLine)
      throw Error("Connect to the internet to open the fleet desk.");
    const state = crypto.randomUUID().replaceAll("-", "");
    localStorage.setItem(
      pendingKey,
      JSON.stringify({ state, task, space: "live", at: Date.now() }),
    );
    status.textContent =
      "Complete staff sign-in and choose Continue in Happy Cars.";
    await openBrowser(startAddress(state));
  } catch (e) {
    status.textContent =
      e.message || "Could not open the private desk. Please retry.";
  } finally {
    opening = false;
  }
}
async function returned(raw) {
  let pending;
  try {
    pending = JSON.parse(localStorage.getItem(pendingKey));
  } catch {
    return;
  }
  if (!acceptCallback(raw, pending)) return;
  localStorage.removeItem(pendingKey);
  // The return link is only a navigation acknowledgement. The server checks the
  // browser's session and the staff role afresh on every workspace request.
  if (Capacitor.getPlatform() === "ios") await Browser.close().catch(() => {});
  try {
    await openBrowser(deskUrl(pending.task, pending.space));
    status.textContent = "Reopen the dashboard to continue.";
  } catch {
    status.textContent = "Tap Open dashboard to continue in the private desk.";
  }
}
document
  .querySelectorAll("[data-task]")
  .forEach((el) =>
    el.addEventListener("click", () => openTask(el.dataset.task)),
  );
document.querySelector("#webdesk").addEventListener("click", async () => {
  try {
    await openBrowser(SITE_ORIGIN + "/");
  } catch {
    status.textContent = "Connect to the internet to open the website.";
  }
});
document.querySelector("#logout").addEventListener("click", async () => {
  localStorage.removeItem(pendingKey);
  try {
    await openBrowser(
      SITE_ORIGIN + "/signout-with-chatgpt?return_to=%2Fmobile%2Flocked",
    );
    status.textContent = "Complete sign-out in the browser.";
  } catch {
    status.textContent = "Reconnect and try sign-out again.";
  }
});
const form = document.querySelector("#estimate"),
  output = document.querySelector("#amount");
function estimate() {
  const f = new FormData(form),
    n = (k) => Number(f.get(k));
  if (n("into") < n("out")) {
    output.textContent =
      "Return odometer must be at least the outgoing reading.";
    return;
  }
  const result = bill({
    start: "2000-01-01T00:00:00Z",
    end: "2000-01-02T00:00:00Z",
    rate: { hours: 24, base: n("base"), km: n("km"), extra: n("extra") },
    handover: { odo: n("out") },
    returned: { odo: n("into") },
    payments: [{ amount: n("advance") }],
  });
  output.textContent =
    result.distance +
    " km driven · " +
    result.excess +
    " excess km (" +
    money(result.excessFee) +
    ") · " +
    money(result.total) +
    " total · " +
    money(Math.abs(result.due)) +
    (result.due < 0 ? " credit" : " due");
}
form.addEventListener("submit", (e) => {
  e.preventDefault();
  estimate();
});
form.addEventListener("input", () => {
  output.textContent = "";
});
await App.addListener("appUrlOpen", (e) => returned(e.url));
const launch = await App.getLaunchUrl();
if (launch?.url) await returned(launch.url);
