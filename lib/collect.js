const EdvironMode = {
  PRODUCTION: "production",
  DEV: "development",
};

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

class Edviron {
  constructor(mode) {
    this.mode = mode || EdvironMode.PRODUCTION;
  }

  collect({ collect_request_id, onSuccess, onError }) {
    if (!collect_request_id) {
      alert("No collect request ID provided.");
      return;
    }

    const prefix = this.mode === EdvironMode.PRODUCTION ? "pg" : "dev.pg";
    const paymentUrl = `https://${prefix}.edviron.com/collect-sdk-payments?collect_id=${collect_request_id}&isBlank=true`;

    const allowedOrigins = [
      "https://pg.edviron.com",
      "https://dev.pg.edviron.com",
    ];

    if (isIOS()) {
      this._collectIOS({
        collect_request_id,
        paymentUrl,
        allowedOrigins,
        onSuccess,
        onError,
      });
    } else {
      this._collectDefault({
        collect_request_id,
        paymentUrl,
        allowedOrigins,
        onSuccess,
        onError,
      });
    }
  }

  _collectIOS({
    collect_request_id,
    paymentUrl,
    allowedOrigins,
    onSuccess,
    onError,
  }) {
    window.location.href = paymentUrl;

    let settled = false;

    const messageHandler = (e) => {
      console.log("Received message:", isIOS());
      if (!allowedOrigins.includes(e.origin)) return;
      if (!e.data?.content) return;

      if (e.data.content.includes("/payment-success") && !settled) {
        settled = true;
        cleanUp();
        try {
          tab.close();
        } catch (_) {}
        onSuccess?.(collect_request_id);
      }

      if (e.data.content.includes("/payment-failure") && !settled) {
        settled = true;
        cleanUp();
        try {
          tab.close();
        } catch (_) {}
        onError?.(collect_request_id);
      }
    };

    const visibilityHandler = () => {
      if (!document.hidden && !settled) {
        setTimeout(() => {
          try {
            if (tab.closed && !settled) {
              settled = true;
              cleanUp();
              onError?.(collect_request_id);
            }
          } catch (_) {}
        }, 500);
      }
    };

    const cleanUp = () => {
      window.removeEventListener("message", messageHandler);
      document.removeEventListener("visibilitychange", visibilityHandler);
    };

    window.addEventListener("message", messageHandler);
    document.addEventListener("visibilitychange", visibilityHandler);
  }

  _collectDefault({
    collect_request_id,
    paymentUrl,
    allowedOrigins,
    onSuccess,
    onError,
  }) {
    const div = document.createElement("div");
    const popup = document.createElement("div");
    const closeButton = document.createElement("button");
    const iframe = document.createElement("iframe");

    div.addEventListener("click", (e) => {
      if (e.target === div) {
        cleanUp();
      }
    });

    div.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100vh;
      display: flex;
      justify-content: center;
      align-items: center;
      z-index: 999999;
      background-color: rgba(0, 0, 0, 0.7);
    `;

    popup.style.cssText = `
      display: flex;
      flex-direction: column;
      width: 420px;
      height: 95%;
    `;

    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.setAttribute("aria-label", "Close popup");
    closeButton.style.cssText = `
      width: 100%;
      height: 48px;
      flex: 0 0 48px;
      border: none;
      border-radius: 12px 12px 0 0;
      background: transparent;
      color: #fff;
      font-size: 24px;
      line-height: 32px;
      cursor: pointer;
      text-align: right;
      padding: 0 12px;
    `;
    closeButton.addEventListener("click", () => {
      cleanUp();
    });

    iframe.id = "mainIframe";
    iframe.src = paymentUrl;
    iframe.style.cssText = `
      border: none;
      border-radius: 0 0 12px 12px;
      width: 100%;
      flex: 1;
      background-color: white;
    `;

    iframe.setAttribute(
      "sandbox",
      [
        "allow-scripts",
        "allow-same-origin",
        "allow-forms",
        "allow-top-navigation-by-user-activation",
        "allow-popups",
        "allow-popups-to-escape-sandbox",
        "allow-scripts allow-forms allow-popups",
      ].join(" "),
    );

    iframe.setAttribute("allow", "payment");

    const messageHandler = (e) => {
      if (!allowedOrigins.includes(e.origin)) return;
      if (!e.data?.content) return;

      if (e.data.content.includes("/payment-success")) {
        onSuccess?.(collect_request_id);
        cleanUp();
      }

      if (e.data.content.includes("/payment-failure")) {
        onError?.(collect_request_id);
        cleanUp();
      }
    };

    const cleanUp = () => {
      window.removeEventListener("message", messageHandler);
      clearInterval(timer);
      try {
        div.remove();
      } catch (_) {}
    };

    iframe.onload = () => {
      window.addEventListener("message", messageHandler);
    };

    const timer = setInterval(() => {
      try {
      } catch (err) {
        onError?.();
        cleanUp();
      }
    }, 3000);

    popup.appendChild(closeButton);
    popup.appendChild(iframe);
    div.appendChild(popup);
    document.body.appendChild(div);
  }
}
