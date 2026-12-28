"use client";
import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
let installEvent = null;

export function MobileLifecycle() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {});
    }
    const offer = (e) => {
      e.preventDefault();
      installEvent = e;
    };
    const installed = () => {
      installEvent = null;
    };
    const hidePrivate = () => {
      document.documentElement.classList.add("fleet-transition");
    };
    const restored = (e) => {
      if (e.persisted) {
        hidePrivate();
        window.location.reload();
      } else document.documentElement.classList.remove("fleet-transition");
    };
    function sendSignOut(e) {
      if (
        !e.target.closest?.('a[href^="/signout-with-chatgpt"], button[data-signout]')
      )
        return;
      hidePrivate();
      try {
        localStorage.setItem("hc-signout-event", crypto.randomUUID());
      } catch {}
    }
    const lock = () => {
      hidePrivate();
      window.location.replace("/mobile/locked");
    };
    const signoutElsewhere = (e) => {
      if (
        e.key === "hc-signout-event" &&
        location.pathname !== "/mobile/locked"
      )
        lock();
    };
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("pagehide", hidePrivate);
    window.addEventListener("pageshow", restored);
    window.addEventListener("storage", signoutElsewhere);
    window.addEventListener("hc-session-ended", lock);
    document.addEventListener("click", sendSignOut);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", installed);
      window.removeEventListener("pagehide", hidePrivate);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("storage", signoutElsewhere);
      window.removeEventListener("hc-session-ended", lock);
      document.removeEventListener("click", sendSignOut);
    };
  }, []);
  return null;
}

export function InstallApp() {
  const [hint, setHint] = useState("");
  async function install() {
    if (
      matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone
    ) {
      setHint("Happy Cars is running from your home screen.");
      return;
    }
    if (installEvent) {
      try {
        await installEvent.prompt();
        await installEvent.userChoice;
      } catch {}
      installEvent = null;
    } else {
      setHint(
        /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
          ? "In Safari, tap Share, then Add to Home Screen. Enable Open as Web App if offered."
          : "In Chrome, open the browser menu and choose Install app or Add to Home screen.",
      );
    }
  }
  return (
    <div className="install-control">
      <button type="button" className="btn secondary" onClick={install}>
        <Download size={16} />
        Install on this device
      </button>
      {hint && <p role="status">{hint}</p>}
    </div>
  );
}
