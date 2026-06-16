# Local API Bridge 🌉

_[Read this in Chinese (中文)](README.md)_

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-green.svg)]()

**Local API Bridge** is a purpose-built Chrome/Edge browser extension (Manifest V3) designed for developers. It serves as a seamless communication bridge, **securely connecting public web pages to services running on your local machine (`127.0.0.1` / `localhost`)**.

Whether you need to bypass browser CORS restrictions, solve Mixed Content issues (HTTPS pages blocked from requesting HTTP endpoints), or establish persistent connections for streaming data from local Large Language Models (LLMs), Local API Bridge handles it perfectly.

---

## ✨ Core Features

- **🚀 Dual-Mode Communication**:
  - **Fetch API**: Seamlessly proxies and forwards standard HTTP requests.
  - **WebSocket API**: Native encapsulation and support for bidirectional WebSocket long connections. Ideal for streaming output from local AI models or real-time state synchronization.
- **🛡️ Robust Keep-Alive System**: Built entirely on Manifest V3 standards, it includes an automated Ping-Pong heartbeat and graceful auto-reconnect mechanism. This completely prevents the background Service Worker from being suspended by the browser, keeping your long-lived connections rock solid.
- **🔒 Secure Whitelisting & Privacy**:
  - **Dynamic Injection**: Scripts are injected only into the origins/paths explicitly listed in `allowedOrigins`. No unnecessary script execution on unrelated websites.
- **📊 Comprehensive Monitoring & Debugging**:
  - Toggle the bridge on/off instantly via the extension popup.
  - Automatically pings the target local service to verify connectivity.
  - **Smart History Grouping**: Automatically collapses high-frequency repeated requests and uses HTTP semantics to group related requests (e.g., Task Submission -> Polling -> Result Fetching) into "Tasks" for a much cleaner debugging log.
  - Maintains a history of up to 500 requests, exportable to JSON/CSV.
  - Provides native browser notifications upon connection failures.
- **🧩 Modern & Extensible Architecture**: Highly decoupled, modular codebase written in native ES Modules. Lightweight, free from heavy bundlers, and extremely easy to customize or extend for your own needs.

---

## 📦 Installation (Developer Mode)

Since this project is primarily aimed at development environments, you can load it directly from the source code:

1. **Clone or download the repository**:
   ```bash
   git clone https://github.com/your-username/local-api-bridge.git
   ```
2. **Open the Extensions Management page**:
   Type `chrome://extensions/` (or `edge://extensions/` for Microsoft Edge) into your browser's address bar and press Enter.
3. **Enable Developer Mode**:
   Find and toggle on the **"Developer mode"** switch (usually in the top right or bottom left corner).
4. **Load the unpacked extension**:
   Click the **"Load unpacked"** button and select the `local-api-bridge` root directory you just cloned.
5. 🎉 **Installation Complete!** Pin the extension icon to your toolbar for quick access.

---

## 🛠️ Usage & Configuration

### 1. Extension Setup

Click the extension icon in your browser toolbar, then click **"打开设置" (Options)**:

- **Allowed Frontend Origins**: Enter the URLs of the frontend web pages allowed to access your local services, one per line (e.g., `https://chat.example.com`, or `http://localhost:3000` for local debugging).
- **IP & Port**: Enter the IP address and port your local service is listening on (typically `127.0.0.1` and your backend port).
- **Enabled**: Check this box to activate the network bridge.

### 2. Web Frontend Integration (Code Examples)

As long as the user has installed this extension and correctly configured the whitelist, the `window.localApiBridge` global object will automatically be injected into your public webpage's context. You only need minimal code to communicate with local services:

#### Standard HTTP Request (Fetch-like syntax)

```javascript
async function callLocalService() {
  if (!window.localApiBridge) {
    return alert(
      "Please install and enable the Local API Bridge browser extension!",
    );
  }

  const res = await window.localApiBridge.fetch({
    method: "POST",
    path: "/api/v1/generate",
    headers: { "Content-Type": "application/json" },
    body: { prompt: "Hello, please introduce yourself." },
  });

  if (res.ok) {
    console.log("✅ Received local response:", res.body);
  } else {
    console.error("❌ Request failed:", res.error);
  }
}
```

#### Establish a WebSocket Connection (Native WS-like syntax)

```javascript
function connectLocalWebSocket() {
  if (!window.localApiBridge) {
    return alert(
      "Please install and enable the Local API Bridge browser extension!",
    );
  }

  // The 'path' will automatically be appended to the local IP/Port configured in the extension
  const ws = new window.localApiBridge.WebSocket("/ws/stream");

  ws.onopen = () => {
    console.log("✅ WebSocket connection established");
    ws.send(JSON.stringify({ action: "subscribe", channel: "sys_logs" }));
  };

  ws.onmessage = (event) => {
    console.log("📥 Received local streaming data:", event.data);
  };

  ws.onerror = (error) => {
    console.error("❌ WebSocket communication error:", error);
  };

  ws.onclose = (event) => {
    console.log(
      `🔒 WebSocket disconnected (Code: ${event.code}, Reason: ${event.reason})`,
    );
  };
}
```

---

## 🏗️ Architecture Overview

This extension is built on the **Chrome Extensions Manifest V3** specification. The core data flow is as follows:

1. **Frontend Injection**: `src/inject/api.js` exposes the `ProxyWebSocket` class and `fetch` method to the frontend page's `window` object.
2. **Cross-Origin Bridging**: When the frontend page invokes a method, data is silently dispatched via `window.postMessage` to the Content Script, which shares the page's lifecycle.
3. **Content Script Relay**: The Content Script (`src/content/index.js`) acts as a middleware. It establishes a persistent connection (Port) to the background Service Worker using `chrome.runtime.connect` and sends periodic Ping heartbeats to keep the link active.
4. **Background Proxy**: Upon receiving commands from the Port, the Background Service Worker (`src/background/ws-manager.js`) instantiates native HTTP Fetch or WebSocket connections to the local system from within its background sandbox. This process completely bypasses the Same-Origin Policy and HTTPS restrictions of the current page, finalizing the communication relay.

---

## 🔒 Security Warnings

- ⚠️ **Never** bind critical or destructive local services to unprotected network interfaces (like `0.0.0.0` or public IPs). Exposing them through this extension means exposing partial control of those services.
- 🛡️ It is highly recommended to strictly define your **Allowed Frontend Origins** whitelist. Do not use wildcards (`*`) or add untrusted websites.

## 📄 License

This project is open-sourced under the [MIT License](LICENSE). You are welcome to freely use, modify, distribute, and commercialize it, provided the original copyright notice is retained.
