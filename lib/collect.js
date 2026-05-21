const EdvironMode = {
  PRODUCTION: "production",
  DEV: "development",
};

const DEEP_LINK_PREFIXES = [
  "upi://",
  "tez://",
  "phonepe://",
  "paytmmp://",
  "gpay://",
  "bhim://",
  "amazonpay://",
  "mobikwik://",
  "freecharge://",
];

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isAllowedPaymentOrigin(origin) {
  if (!origin) return false;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === "pg.edviron.in" ||
      hostname === "dev.pg.edviron.in" ||
      hostname === "pg.edviron.com" ||
      hostname === "dev.pg.edviron.com" ||
      hostname === "127.0.0.1" ||
      hostname === "localhost"
    );
  } catch {
    return false;
  }
}

/** Android package → iOS app URL scheme (when intent:// is sent from PG). */
const INTENT_PACKAGE_TO_APP = {
  "net.one97.paytm": (path) => `paytmmp://upi/${path}`,
  "com.phonepe.app": (path) => `phonepe://${path}`,
  "com.google.android.apps.nbu.paisa.user": (path) => `tez://${path}`,
  "com.google.android.apps.walletnfcrel": (path) => `gpay://${path}`,
};

function appDeepLinkFromIntentPackage(packageName, pathPart) {
  const build = INTENT_PACKAGE_TO_APP[packageName.toLowerCase()];
  return build ? build(pathPart) : null;
}

/**
 * Android intent:// URLs do not work on iOS. Convert to scheme://path when possible.
 */
function normalizeDeepLink(url) {
  if (!url || typeof url !== "string") return "";

  const trimmed = url.trim();
  const lower = trimmed.toLowerCase();

  if (!lower.startsWith("intent://")) return trimmed;

  const afterIntent = trimmed.slice("intent://".length);
  const hashIdx = afterIntent.indexOf("#Intent");
  const pathPart = hashIdx >= 0 ? afterIntent.slice(0, hashIdx) : afterIntent;
  const intentFragment = hashIdx >= 0 ? afterIntent.slice(hashIdx + 1) : "";

  if (intentFragment) {
    const packageMatch = intentFragment.match(/(?:^|[;])package=([^;]+)/i);
    if (packageMatch && isIOS()) {
      const appLink = appDeepLinkFromIntentPackage(packageMatch[1], pathPart);
      if (appLink) return appLink;
    }

    const schemeMatch = intentFragment.match(/(?:^|[;])scheme=([^;]+)/i);
    if (schemeMatch) {
      return `${schemeMatch[1].toLowerCase()}://${pathPart}`;
    }

    const fallbackMatch = intentFragment.match(
      /S\.browser_fallback_url=([^;]+)/i
    );
    if (fallbackMatch) {
      try {
        return decodeURIComponent(fallbackMatch[1]);
      } catch {
        /* use embedded upi below */
      }
    }
  }

  const embeddedUpi = trimmed.match(/(upi:\/\/[^\s#;]+)/i);
  if (embeddedUpi) return embeddedUpi[1];

  return trimmed;
}

class Edviron {
  constructor(mode) {
    this.mode = mode || EdvironMode.PRODUCTION;
    this._deepLinkPrompt = null;
  }

  _isDeepLink(url) {
    if (!url || typeof url !== "string") return false;
    const lower = url.toLowerCase();
    return DEEP_LINK_PREFIXES.some((prefix) => lower.startsWith(prefix));
  }

  _isExternalScheme(url) {
    try {
      const scheme = url.split(":")[0].toLowerCase();
      return scheme && scheme !== "http" && scheme !== "https";
    } catch {
      return false;
    }
  }

  _shouldOpenExternally(url) {
    return this._isDeepLink(url) || this._isExternalScheme(url);
  }

  /**
   * Must run inside a user gesture on iOS (button click). Android may call directly.
   */
  _launchExternal(url) {
    try {
      window.location.assign(url);
    } catch (err) {
      console.error("Failed to launch external URL:", url, err);
      const link = document.createElement("a");
      link.href = url;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  _removeDeepLinkPrompt() {
    if (this._deepLinkPrompt?.parentNode) {
      this._deepLinkPrompt.remove();
    }
    this._deepLinkPrompt = null;
  }

  /**
   * iOS Safari blocks custom schemes unless navigation is triggered by a tap.
   * postMessage from iframe is not a user gesture — show a parent-page button.
   */
  _promptTapToOpenApp(url, overlay) {
    this._removeDeepLinkPrompt();

    const prompt = document.createElement("div");
    prompt.id = "edviron-deep-link-prompt";
    prompt.style.cssText = `
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      padding: 16px 20px calc(16px + env(safe-area-inset-bottom));
      background: #fff;
      box-shadow: 0 -4px 24px rgba(0,0,0,0.15);
      z-index: 1000000;
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: stretch;
      font-family: system-ui, -apple-system, sans-serif;
    `;

    const text = document.createElement("p");
    text.textContent = "Tap below to open your UPI / payment app";
    text.style.cssText = "margin: 0; font-size: 14px; color: #333; text-align: center;";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = "Open payment app";
    btn.style.cssText = `
      padding: 14px 20px;
      font-size: 16px;
      font-weight: 600;
      color: #fff;
      background: #2563eb;
      border: none;
      border-radius: 10px;
      cursor: pointer;
    `;
    btn.addEventListener("click", () => this._launchExternal(url));

    prompt.appendChild(text);
    prompt.appendChild(btn);
    (overlay || document.body).appendChild(prompt);
    this._deepLinkPrompt = prompt;
  }

  _handleDeepLink(rawDeepLink, overlay) {
    const deepLink = normalizeDeepLink(rawDeepLink);
    if (!deepLink || !this._shouldOpenExternally(deepLink)) return false;

    if (isIOS()) {
      this._promptTapToOpenApp(deepLink, overlay);
    } else {
      this._launchExternal(deepLink);
    }
    return true;
  }

  collect({ collect_request_id, onSuccess, onError }) {
    if (!collect_request_id) {
      alert("No collect request ID provided.");
      return;
    }

    const prefix = this.mode === EdvironMode.PRODUCTION ? "pg" : "dev.pg";
    const collectUrl = `https://${prefix}.edviron.in/collect-sdk-payments?collect_id=${encodeURIComponent(collect_request_id)}`;

    const overlay = document.createElement("div");
    overlay.id = "edviron-overlay";
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100vh;
      background: rgba(0, 0, 0, 0.7);
      display: flex;
      justify-content: center;
      align-items: center;
      z-index: 999999;
    `;

    const iframe = document.createElement("iframe");
    iframe.id = "mainIframe";
    iframe.src = collectUrl;
    iframe.setAttribute(
      "allow",
      "payment *; fullscreen *; clipboard-write *"
    );
    iframe.style.cssText = `
      border: none;
      border-radius: 12px;
      width: 420px;
      max-width: 100%;
      height: 95%;
      background: #ffffff;
    `;

    const cleanUp = () => {
      window.removeEventListener("message", messageHandler);
      this._removeDeepLinkPrompt();
      if (overlay.parentNode) overlay.remove();
    };

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) cleanUp();
    });

    const messageHandler = (event) => {
      if (!isAllowedPaymentOrigin(event.origin)) return;

      const data = event.data || {};
      const content = String(data.content || "");

      if (data.deepLink && this._handleDeepLink(data.deepLink, overlay)) {
        return;
      }

      if (content.includes("payment-success")) {
        cleanUp();
        onSuccess?.(collect_request_id);
        return;
      }

      if (content.includes("payment-failure")) {
        cleanUp();
        onError?.();
      }
    };

    iframe.onload = () => {
      window.addEventListener("message", messageHandler);
    };

    overlay.appendChild(iframe);
    document.body.appendChild(overlay);
  }
}
