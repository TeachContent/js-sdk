# Local testing for collect.js

## 1. Start the server (on your Mac)

From the repo root:

```bash
cd /Users/devps/Desktop/js-sdk
python3 -m http.server 8765 --bind 0.0.0.0
```

## 2. On your computer

Open: **http://127.0.0.1:8765/test/**

- **Mock tests** (no API): use “Open mock payment + intent deep link” or “Mock with upi:// only”.
- **Real payment**: paste a dev `collect_request_id`, click “Open payment iframe”.

## 3. On your iPhone / Android (same Wi‑Fi)

1. Find your Mac’s LAN IP: `ipconfig getifaddr en0` (often `192.168.x.x`).
2. On the phone browser open: **http://192.168.x.x:8765/test/**

### What to expect

| Device | Mock “Pay with Intent” |
|--------|-------------------------|
| **iPhone** | Bottom bar: **“Open payment app”** → tap it → UPI / wallet app should open (or iOS “Open in …?”). |
| **Android** | App may open immediately without the bottom bar. |

If the bottom bar never appears on iPhone, the payment page is not sending `deepLink` in `postMessage`.

## 4. Real end-to-end test (dev PG)

1. Create a collect request via your **development** API and copy `collect_request_id`.
2. On the test page, mode = **development**, paste the ID, **Open payment iframe**.
3. On the phone, go through intent / UPI on the real PG UI.
4. Confirm the iOS bottom bar appears when you choose intent.

## 5. Deployed script test

After publishing `collect.js` to `https://edviron.in/collect.js`, your merchant site must load that URL (or this local copy during dev). Hard-refresh on mobile to avoid cache.

## Troubleshooting

- **Safari private mode / IT policy** can block custom URL schemes.
- **Simulator**: iOS Simulator often does not open real UPI apps; use a physical device.
- **HTTPS merchant + HTTP test**: use the LAN `http://` test page only for SDK mock; production merchant should be HTTPS.
