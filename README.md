# Local API Bridge 🌉

_[Read this in English](README_en.md)_

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-green.svg)]()

**Local API Bridge** 是一款为开发者量身定制的 Chrome/Edge 浏览器扩展（Manifest V3）。它可以作为无缝通信的桥梁，**安全地将公网 Web 页面与用户本地的服务（`127.0.0.1` / `localhost`）连接起来**。

无论是解决浏览器跨域（CORS）问题、突破 HTTPS 页面请求 HTTP 接口被拦截的混合内容（Mixed Content）限制，还是连接本地大语言模型（LLM）等需要长连接的流式输出场景，Local API Bridge 都能完美胜任。

---

## ✨ 核心特性

- **🚀 双模通信支持**：
  - **Fetch API**：支持常规 HTTP 请求的无缝代理与转发。
  - **WebSocket API**：原生封装并支持 WebSocket 双向长连接，非常适合本地 AI 大模型流式输出或实时状态同步等场景。
- **🛡️ 强力心跳保活**：基于 Manifest V3 标准重构，内置 Ping-Pong 心跳以及优雅的断线重连机制，彻底解决后台 Service Worker 易被系统强行休眠的问题，让长连接坚如磐石。
- **🔒 安全可控的白名单策略**：为防止本地接口被恶意网页扫描或滥用，插件内置了严格的来源白名单机制。
  - **动态注入**：脚本仅在允许的来源 (`allowedOrigins`) 中加载，不在无关网页浪费资源。
- **📊 完善的监控与调试面板**：
  - 在弹窗中一键启停桥接。
  - 自动检测本地目标服务的连通性 (Ping)。
  - **智能历史记录**：自动折叠高频重复请求，并基于 HTTP 语义自动将关联请求（如：任务提交 -> 轮询 -> 结果获取）归类为“任务”，让调试日志清晰易读。
  - 内置最多 500 条请求的完整历史记录，支持导出为 JSON/CSV。
  - 请求发生异常断联时，支持浏览器系统级的失败通知。
- **🧩 现代化极客架构**：代码模块化高解耦，基于原生 ES Modules 编写，不依赖繁重的打包工具，轻量且极其易于定制和二次开发。

---

## 📦 安装指南 (开发者模式)

由于此项目主要面向开发者环境，通过源码加载即可立即使用：

1. **克隆或下载本项目**：
   ```bash
   git clone https://github.com/your-username/local-api-bridge.git
   ```
2. **打开扩展管理页面**：
   在浏览器地址栏输入 `chrome://extensions/`（Edge 浏览器为 `edge://extensions/`）并回车。
3. **开启开发者模式**：
   在页面右上角（或左下角）找到并开启 **“开发者模式”** (Developer mode) 开关。
4. **加载已解压的扩展程序**：
   点击 **“加载已解压的扩展程序”** (Load unpacked)，选择您刚刚克隆的 `local-api-bridge` 根目录。
5. 🎉 **安装成功！** 请将扩展图标固定（Pin）到工具栏，以便快速呼出面板。

---

## 🛠️ 接入与配置指南

### 1. 扩展端基础配置

点击浏览器工具栏的插件图标，再点击 **“打开设置” (Options)**：

- **Allowed Frontend Origins**：输入允许接入本地服务的前端页面 URL，每行一个（例如：`https://chat.example.com`，本地调试可填 `http://localhost:3000`）。
- **IP & Port**：输入您本地服务监听的 IP 和 端口（通常为 `127.0.0.1` 以及对应的后端端口）。
- **Enabled**：勾选以启用网络桥接功能。

### 2. Web 前端无感调用 (代码示例)

只要用户安装了本插件并正确配置了白名单，您的公网网页上下文中就会被自动注入 `window.localApiBridge` 全局对象。您在前端只需写极少量的代码即可与本地服务对话：

#### 发送普通 HTTP 请求 (类 Fetch 写法)

```javascript
async function callLocalService() {
  if (!window.localApiBridge) {
    return alert("请先安装并启用 Local API Bridge 浏览器扩展！");
  }

  const res = await window.localApiBridge.fetch({
    method: "POST",
    path: "/api/v1/generate",
    headers: { "Content-Type": "application/json" },
    body: { prompt: "你好，请自我介绍" },
  });

  if (res.ok) {
    console.log("✅ 收到本地响应:", res.body);
  } else {
    console.error("❌ 请求失败:", res.error);
  }
}
```

#### 建立 WebSocket 长连接 (类原生 WS 写法)

```javascript
function connectLocalWebSocket() {
  if (!window.localApiBridge) {
    return alert("请先安装并启用 Local API Bridge 浏览器扩展！");
  }

  // 这里的 path 会自动拼接在扩展内设置的本地 IP/Port 之后
  const ws = new window.localApiBridge.WebSocket("/ws/stream");

  ws.onopen = () => {
    console.log("✅ WebSocket 连接已建立");
    ws.send(JSON.stringify({ action: "subscribe", channel: "sys_logs" }));
  };

  ws.onmessage = (event) => {
    console.log("📥 收到本地推送流数据:", event.data);
  };

  ws.onerror = (error) => {
    console.error("❌ WebSocket 通信出错:", error);
  };

  ws.onclose = (event) => {
    console.log(
      `🔒 WebSocket 连接断开 (代码: ${event.code}, 理由: ${event.reason})`,
    );
  };
}
```

---

## 🏗️ 底层架构原理解析

本插件基于 **Chrome Extensions Manifest V3** 规范设计，核心数据流转链路如下：

1. **前端对象注入**：`src/inject/api.js` 将 `ProxyWebSocket` 类与 `fetch` 方法挂载到前端页面的 `window` 对象上。
2. **跨域桥接投递**：前端页面调用方法时，数据通过 `window.postMessage` 静默投递给与页面同生命周期的 Content Script。
3. **内容脚本中转**：Content Script (`src/content/index.js`) 作为中间件，负责建立基于 `chrome.runtime.connect` 的长连接（Port）至后台 Service Worker，并定时发送 Ping 心跳包维持链路活跃。
4. **后台实体代理**：Background Service Worker (`src/background/ws-manager.js`) 接收到来自 Port 的指令后，在后台沙盒中创建原生的、不受当前页面同源策略和 HTTPS 限制的 HTTP Fetch 或 WebSocket 实例连接本地系统，完成最终的通信中转。

---

## 🔒 风险提示与安全须知

- ⚠️ 永远不要将带有修改或删除性质的高危本地服务绑定到不受保护的网卡 (如 `0.0.0.0` 及公网 IP)，暴露本插件即意味着暴露了该服务的部分控制权。
- 🛡️ 强烈建议严格设定 **Allowed Frontend Origins** 白名单。请勿随意添加 `*` 或不信任的站点。

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 协议开源。欢迎自由地进行使用、修改、分发及商业应用，使用时请保留版权声明信息。
