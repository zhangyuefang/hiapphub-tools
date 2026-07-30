import type { Plugin, ViteDevServer } from "vite";
import { readFileSync, existsSync, watch as fsWatch } from "node:fs";
import { resolve } from "node:path";
import { WebSocket } from "ws";

export interface HapDevOptions {
  devtools?: boolean;
  manifest?: string;
  devtoolsPort?: number;
}

const BRIDGE_MOCK_ID = "/@hap-dev/bridge-mock.js";

let devtoolsWs: WebSocket | null = null;

function sendToDevTools(msg: object) {
  if (devtoolsWs?.readyState === WebSocket.OPEN) {
    devtoolsWs.send(JSON.stringify(msg));
  }
}

export default function hapDev(options: HapDevOptions = {}): Plugin {
  const { devtools = true, manifest = "./manifest.json", devtoolsPort = 19768 } = options;
  let server: ViteDevServer;
  let root: string;
  let isBuild = false;

  return {
    name: "vite-plugin-hap-dev",
    configResolved(config) {
      root = config.root;
      isBuild = config.command === "build";
    },
    configureServer(srv) {
      server = srv;
      if (devtools) {
        setupDevToolsChannel(server, root, manifest);
        connectToDevTools(root, manifest, devtoolsPort, server);
      }
    },
    handleHotUpdate({ file, modules }) {
      const rel = file.replace(root, "").replace(/^\//, "");
      sendToDevTools({
        type: "custom",
        event: "hap:hmr:update",
        data: { file: rel, modules: modules.map(m => m.id || m.url) },
      });
    },
    transformIndexHtml() {
      if (isBuild) return [];
      return [
        {
          tag: "script",
          attrs: { type: "module", src: BRIDGE_MOCK_ID },
          injectTo: "head-prepend",
        },
      ];
    },
    resolveId(id) {
      if (isBuild) return undefined;
      if (id === BRIDGE_MOCK_ID) return id;
    },
    load(id) {
      if (isBuild) return undefined;
      if (id === BRIDGE_MOCK_ID) return generateBridgeMock();
    },
  };
}

function setupDevToolsChannel(server: ViteDevServer, root: string, manifestPath: string) {
  const absManifest = resolve(root, manifestPath);

  server.ws.on("hap:project:info", (_data, client) => {
    client.send("hap:project:data", {
      payload: { root, manifest: absManifest },
    });
  });
}

function generateBridgeMock(): string {
  return `
const mockDB = new Map();

const hap = {
  app: { id: "dev.local.app", version: "0.0.0-dev", dataDir: "/tmp/hap-dev-data" },
  fs: {
    async readTextFile(p) { console.log("[hap.fs.readTextFile]", p); return ""; },
    async writeTextFile(p, c) { console.log("[hap.fs.writeTextFile]", p); },
    async exists(p) { console.log("[hap.fs.exists]", p); return false; },
    async remove(p) { console.log("[hap.fs.remove]", p); },
    async readDir(p) { console.log("[hap.fs.readDir]", p); return []; },
    async createDir(p) { console.log("[hap.fs.createDir]", p); },
    async metadata(p) { console.log("[hap.fs.metadata]", p); return { size: 0, isDir: false, isFile: true, createdAt: 0, modifiedAt: 0, accessedAt: 0 }; },
  },
  clipboard: {
    async readText() { return await navigator.clipboard.readText(); },
    async writeText(t) { await navigator.clipboard.writeText(t); },
  },
  db: {
    async get(k) { return mockDB.get(k) ?? null; },
    async set(k, v) { mockDB.set(k, v); },
    async delete(k) { mockDB.delete(k); },
    async list(prefix = "") { return [...mockDB.entries()].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })); },
  },
  http: {
    async fetch(url, opts = {}) {
      const res = await globalThis.fetch(url, { method: opts.method, headers: opts.headers, body: opts.body });
      return { status: res.status, headers: Object.fromEntries(res.headers.entries()), body: await res.text() };
    },
  },
  system: {
    async platform() { return navigator.platform.includes("Mac") ? "macos" : navigator.platform.includes("Win") ? "windows" : "linux"; },
    async arch() { return "unknown"; },
    async hostname() { return location.hostname; },
  },
  dialog: {
    async openFile() { console.log("[hap.dialog.openFile] mock"); return null; },
    async openDirectory() { console.log("[hap.dialog.openDirectory] mock"); return null; },
    async saveFile() { console.log("[hap.dialog.saveFile] mock"); return null; },
    async message(title, msg) { alert(title + "\\n" + msg); },
    async confirm(title, msg) { return globalThis.confirm(title + "\\n" + msg); },
  },
  window: {
    async create(label, opts) { console.log("[hap.window.create]", label, opts); },
    async close(label) { console.log("[hap.window.close]", label); },
    async setTitle(t) { document.title = t; },
    async setSize(w, h) { console.log("[hap.window.setSize]", w, h); },
    async center() { console.log("[hap.window.center]"); },
    async minimize() { console.log("[hap.window.minimize]"); },
    async maximize() { console.log("[hap.window.maximize]"); },
    async createSubWindow(subId, title, url, opts) { console.log("[hap.window.createSubWindow]", subId, title, url, opts); },
    async closeSubWindow(subId) { console.log("[hap.window.closeSubWindow]", subId); },
    onMessage(cb) { console.log("[hap.window.onMessage] registered"); return "mock-msg-id"; },
    onResize(cb) { window.addEventListener("resize", () => cb({ width: window.innerWidth, height: window.innerHeight })); return "mock-resize-id"; },
  },
  notification: {
    async show(title, body) { new Notification(title, { body }); },
  },
  i18n: {
    locale: navigator.language,
    t(key) { return key; },
  },
  crypto: {
    async hash(alg, data) {
      const a = alg.toLowerCase();
      const map = { sha256: "SHA-256", sha384: "SHA-384", sha512: "SHA-512", "sha-256": "SHA-256", "sha-512": "SHA-512" };
      const name = map[a];
      if (!name) { console.warn("[hap.crypto.hash] unsupported algorithm in browser mock:", alg); return ""; }
      const enc = new TextEncoder().encode(data);
      const buf = await globalThis.crypto.subtle.digest(name, enc);
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
    },
    async randomBytes(len) {
      const buf = new Uint8Array(len);
      globalThis.crypto.getRandomValues(buf);
      return [...buf].map(b => b.toString(16).padStart(2, "0")).join("");
    },
  },
  hal: async function(module, fn, params) {
    console.log("[hap.hal]", module + "." + fn, params);
    return null;
  },
  process: {
    async exec(cmd, args, opts) { console.log("[hap.process.exec]", cmd, args); return { code: 0, stdout: "", stderr: "" }; },
    async spawn(cmd, args) { console.log("[hap.process.spawn]", cmd, args); return { pid: 0 }; },
  },
  tray: {
    async setIcon() {},
    async setTooltip() {},
    async setMenu() {},
    async updateMenuItem() {},
    async setBlink() {},
    async setBadge() {},
    onAction() {},
    onClick() {},
    onDoubleClick() {},
    async show() {},
    async hide() {},
  },
  event: {
    _listeners: new Map(),
    async emit(name, payload) {
      const cbs = hap.event._listeners.get(name) || [];
      cbs.forEach(cb => cb(payload));
    },
    on(name, cb) {
      if (!hap.event._listeners.has(name)) hap.event._listeners.set(name, []);
      hap.event._listeners.get(name).push(cb);
    },
    off(name, cb) {
      const cbs = hap.event._listeners.get(name) || [];
      hap.event._listeners.set(name, cbs.filter(c => c !== cb));
    },
  },
};

if (!window.hap) {
  window.hap = hap;
  console.log("%c[HAP Dev] Bridge Mock injected", "color: #4CAF50; font-weight: bold");
}
`;
}

function getActualPort(server: ViteDevServer): number {
  const addr = server.httpServer?.address();
  if (addr && typeof addr === 'object') return addr.port;
  return server.config.server.port || 5173;
}

function connectToDevTools(root: string, manifestPath: string, port: number, server: ViteDevServer) {
  const absManifest = resolve(root, manifestPath);
  let retries = 0;
  const MAX_RETRIES = 10;
  const RETRY_DELAY = 3000;
  let registered = false;

  function sendRegister(ws: WebSocket) {
    if (registered) return;
    registered = true;
    let manifestData = null;
    if (existsSync(absManifest)) {
      try { manifestData = JSON.parse(readFileSync(absManifest, "utf-8")); } catch {}
    }
    const serverPort = getActualPort(server);
    ws.send(JSON.stringify({
      type: "register",
      role: "plugin",
      manifest: manifestData,
      root,
      port: serverPort,
    }));
    console.log(`\x1b[36m[hap-dev]\x1b[0m Connected to DevTools on :${port}, app port: ${serverPort}`);
  }

  function tryConnect() {
    if (retries >= MAX_RETRIES) return;
    devtoolsWs = new WebSocket(`ws://127.0.0.1:${port}`);
    const ws = devtoolsWs;
    registered = false;

    ws.on("open", () => {
      retries = 0;
      if (server.httpServer?.listening) {
        sendRegister(ws);
      } else {
        server.httpServer?.once("listening", () => sendRegister(ws));
      }
    });

    ws.on("message", (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === "locale" && msg.locale) {
          server.ws.send("hap:locale:changed", { locale: msg.locale });
        } else if (msg.type === "custom" && msg.event) {
          server.ws.send(msg.event, msg.data || {});
        }
      } catch {}
    });

    ws.on("close", () => {
      devtoolsWs = null;
      retries++;
      if (retries < MAX_RETRIES) {
        setTimeout(tryConnect, RETRY_DELAY);
      }
    });

    ws.on("error", () => {
      ws?.close();
    });
  }

  server.ws.on("hap:bridge:log", (data) => {
    sendToDevTools({ type: "custom", event: "hap:bridge:log", data });
  });

  server.ws.on("hap:hmr:update", (data) => {
    sendToDevTools({ type: "custom", event: "hap:hmr:update", data });
  });

  if (existsSync(absManifest)) {
    let debounce: ReturnType<typeof setTimeout> | null = null;
    fsWatch(absManifest, () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => {
        try {
          const content = JSON.parse(readFileSync(absManifest, "utf-8"));
          sendToDevTools({ type: "custom", event: "hap:manifest:changed", data: { manifest: content, root } });
          server.ws.send('hap:manifest:changed', { manifest: content });
        } catch {}
      }, 300);
    });
  }

  tryConnect();
}

export { hapDev };
