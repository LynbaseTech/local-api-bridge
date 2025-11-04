// 注入到前端页面：将 window.postMessage 的请求转发到 extension，并把回复回传给页面

(function () {
  // Listen for messages from page
  window.addEventListener("message", (ev) => {
    if (!ev.data || ev.data.__FROM_PAGE__ !== "LOCAL_BRIDGE") return;

    const payload = ev.data.payload;
    // forward to extension background
    chrome.runtime.sendMessage(payload, (res) => {
      window.postMessage(
        {
          __FROM_EXTENSION__: "LOCAL_BRIDGE",
          requestId: ev.data.requestId,
          response: res,
        },
        "*"
      );
    });
  });

  // Optionally expose a minimal API for easier use
  window.localApiBridge = {
    async fetch(opts) {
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
        window.postMessage(
          {
            __FROM_PAGE__: "LOCAL_BRIDGE",
            requestId,
            payload: Object.assign({ type: "BRIDGE_FETCH" }, opts),
          },
          "*"
        );
      });
    },
  };
})();
