(function () {
  const listeners = new Map(); // connectionId -> ProxyWebSocket instance

  class ProxyWebSocket {
    constructor(path) {
      this.connectionId = Math.random().toString(36).slice(2);
      this.readyState = 0; // CONNECTING
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;
      
      listeners.set(this.connectionId, this);

      window.postMessage({
        __FROM_PAGE__: "LOCAL_BRIDGE",
        payload: { type: "WS_CONNECT", connectionId: this.connectionId, path }
      }, "*");
    }

    send(data) {
      if (this.readyState !== 1) {
        console.error("ProxyWebSocket is not open");
        return;
      }
      window.postMessage({
        __FROM_PAGE__: "LOCAL_BRIDGE",
        payload: { type: "WS_MESSAGE", connectionId: this.connectionId, data }
      }, "*");
    }

    close() {
      if (this.readyState === 3) return;
      this.readyState = 2; // CLOSING
      window.postMessage({
        __FROM_PAGE__: "LOCAL_BRIDGE",
        payload: { type: "WS_DISCONNECT", connectionId: this.connectionId }
      }, "*");
    }
    
    _handleMessage(msg) {
      switch(msg.type) {
        case "WS_OPEN":
          this.readyState = 1; // OPEN
          if (this.onopen) this.onopen();
          break;
        case "WS_MESSAGE":
          if (this.onmessage) this.onmessage({ data: msg.data });
          break;
        case "WS_ERROR":
          if (this.onerror) this.onerror({ error: msg.error });
          break;
        case "WS_CLOSE":
          this.readyState = 3; // CLOSED
          listeners.delete(this.connectionId);
          if (this.onclose) this.onclose({ code: msg.code, reason: msg.reason, wasClean: msg.wasClean });
          break;
      }
    }
  }

  // Handle incoming messages from extension
  window.addEventListener("message", (ev) => {
    if (!ev.data || ev.data.__FROM_EXTENSION__ !== "LOCAL_BRIDGE") return;
    
    const payload = ev.data.payload;
    if (payload && payload.connectionId) {
      const ws = listeners.get(payload.connectionId);
      if (ws) {
        ws._handleMessage(payload);
      }
    } else if (payload && payload.type === "WS_DISCONNECT_ALL") {
      for (const ws of listeners.values()) {
        ws.readyState = 3; // CLOSED
        if (ws.onclose) ws.onclose({ code: 1006, reason: "Background disconnected", wasClean: false });
      }
      listeners.clear();
    }
  });

  window.localApiBridge = {
    fetch: async function(opts) {
      return new Promise((resolve) => {
        const requestId = Math.random().toString(36).slice(2);
        const handler = (ev) => {
          if (
            ev.data &&
            ev.data.__FROM_EXTENSION__ === "LOCAL_BRIDGE" &&
            ev.data.requestId === requestId
          ) {
            window.removeEventListener("message", handler);
            resolve(ev.data.response);
          }
        };
        window.addEventListener("message", handler);
        window.postMessage({
          __FROM_PAGE__: "LOCAL_BRIDGE",
          requestId,
          payload: Object.assign({ type: "BRIDGE_FETCH" }, opts),
        }, "*");
      });
    },
    WebSocket: ProxyWebSocket
  };
})();
