import * as vscode from 'vscode';
import WebSocket from 'ws';

let ws: WebSocket | null = null;
let token: string = '';
let statusBar: vscode.StatusBarItem;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let outputChannel: vscode.OutputChannel;
let previewPanel: vscode.WebviewPanel | null = null;
let appList: AppInfo[] = [];

interface AppInfo {
  appId: string;
  status: string;
  windows?: string[];
}

export function activate(context: vscode.ExtensionContext) {
  outputChannel = vscode.window.createOutputChannel('HAP DevTools');
  context.subscriptions.push(outputChannel);

  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.command = 'hap.status';
  statusBar.text = '$(plug) HAP';
  statusBar.show();
  context.subscriptions.push(statusBar);

  context.subscriptions.push(
    vscode.commands.registerCommand('hap.connect', () => connect()),
    vscode.commands.registerCommand('hap.disconnect', () => disconnect()),
    vscode.commands.registerCommand('hap.status', () => showStatus()),
    vscode.commands.registerCommand('hap.showLog', () => outputChannel.show()),
    vscode.commands.registerCommand('hap.listApps', () => listApps()),
    vscode.commands.registerCommand('hap.sendLocale', () => sendLocale()),
    vscode.commands.registerCommand('hap.triggerHmr', () => triggerHmr()),
    vscode.commands.registerCommand('hap.refreshApp', () => refreshApp()),
    vscode.commands.registerCommand('hap.showPreview', () => showPreviewPanel(context)),
    vscode.commands.registerCommand('hap.eval', () => evalCommand()),
  );

  const config = vscode.workspace.getConfiguration('hap.devtools');
  if (config.get<boolean>('autoConnect')) {
    connect();
  }

  setupFileWatcher(context);
}

export function deactivate() {
  disconnect();
}

function getConfig() {
  const config = vscode.workspace.getConfiguration('hap.devtools');
  return {
    host: config.get<string>('host') || '127.0.0.1',
    wsPort: config.get<number>('wsPort') || 19768,
    httpPort: config.get<number>('httpPort') || 19769,
    hmrEnabled: config.get<boolean>('hmrOnSave') !== false,
  };
}

function log(msg: string) {
  const ts = new Date().toLocaleTimeString();
  outputChannel.appendLine(`[${ts}] ${msg}`);
}

function connect() {
  if (ws?.readyState === WebSocket.OPEN) return;
  const { host, wsPort } = getConfig();
  const url = `ws://${host}:${wsPort}`;

  log(`Connecting to ${url}...`);
  try {
    ws = new WebSocket(url);
  } catch (e) {
    log(`Connection failed: ${e}`);
    scheduleReconnect();
    return;
  }

  ws.on('open', () => {
    statusBar.text = '$(check) HAP';
    statusBar.tooltip = `Connected to ${url}`;
    log('Connected');
    vscode.window.setStatusBarMessage('$(check) HAP Connected', 3000);

    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
    ws!.send(JSON.stringify({ type: 'register', role: 'plugin', manifest: readManifest(root), root, port: 0 }));
    ws!.send(JSON.stringify({ type: 'get_token' }));
  });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      handleMessage(msg);
    } catch {}
  });

  ws.on('close', () => {
    statusBar.text = '$(plug) HAP';
    statusBar.tooltip = 'Disconnected';
    ws = null;
    log('Disconnected');
    scheduleReconnect();
    updatePreview();
  });

  ws.on('error', (err) => {
    log(`WS error: ${err.message}`);
    ws?.close();
  });
}

function disconnect() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  ws?.close();
  ws = null;
  token = '';
  statusBar.text = '$(plug) HAP';
  statusBar.tooltip = 'Disconnected';
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => { reconnectTimer = null; connect(); }, 5000);
}

function handleMessage(msg: { type?: string; [key: string]: unknown }) {
  switch (msg.type) {
    case 'token':
      token = (msg.token as string) || '';
      log(`Token acquired`);
      fetchAppList();
      break;
    case 'custom':
      handleCustomEvent(msg);
      break;
    case 'locale':
      log(`Locale changed: ${msg.locale}`);
      break;
  }
}

function handleCustomEvent(msg: { [key: string]: unknown }) {
  const event = (msg as { event?: string }).event;
  if (!event) return;
  if (event === 'hap:hmr:update') {
    const d = msg.data as { file?: string } | undefined;
    if (d?.file) vscode.window.setStatusBarMessage(`$(sync~spin) HMR: ${d.file}`, 2000);
  } else if (event === 'hap:hmr:done') {
    vscode.window.setStatusBarMessage('$(check) HMR complete', 2000);
  } else if (event === 'hap:log') {
    const d = msg.data as { level?: string; source?: string; message?: string } | undefined;
    if (d?.message) {
      const ts = new Date().toLocaleTimeString();
      const lvl = (d.level || 'info').toUpperCase();
      outputChannel.appendLine(`[${ts}] [${lvl}] [${d.source || 'app'}] ${d.message}`);
    }
  }
  log(`Event: ${event}`);
}

function triggerHmr() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    vscode.window.showWarningMessage('HAP: Not connected');
    return;
  }
  ws.send(JSON.stringify({ type: 'custom', event: 'hap:hmr:trigger', data: { timestamp: Date.now() } }));
  log('HMR triggered');
  vscode.window.setStatusBarMessage('$(sync~spin) HMR triggered', 3000);
}

function refreshApp() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    vscode.window.showWarningMessage('HAP: Not connected');
    return;
  }
  ws.send(JSON.stringify({ type: 'custom', event: 'hap:app:refresh', data: { timestamp: Date.now() } }));
  vscode.window.setStatusBarMessage('$(sync) Refresh sent', 2000);
}

function setupFileWatcher(context: vscode.ExtensionContext) {
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{ts,tsx,js,jsx,css,html,json}');
  watcher.onDidChange((uri) => {
    const { hmrEnabled } = getConfig();
    if (hmrEnabled && ws?.readyState === WebSocket.OPEN) {
      const relativePath = vscode.workspace.asRelativePath(uri);
      ws.send(JSON.stringify({ type: 'custom', event: 'hap:file:changed', data: { file: relativePath, timestamp: Date.now() } }));
    }
  });
  context.subscriptions.push(watcher);
}

function showStatus() {
  const connected = ws?.readyState === WebSocket.OPEN;
  const { host, wsPort } = getConfig();
  const items: vscode.QuickPickItem[] = [
    { label: connected ? '$(check) Connected' : '$(x) Disconnected', description: `${host}:${wsPort}` },
    { label: '$(plug) Connect' },
    { label: '$(debug-disconnect) Disconnect' },
    { label: '$(list-flat) List Apps' },
    { label: '$(globe) Set Locale' },
    { label: '$(sync) Trigger HMR' },
    { label: '$(refresh) Refresh App' },
    { label: '$(terminal) Eval JS' },
    { label: '$(output) Show Log' },
    { label: '$(preview) Preview Panel' },
  ];
  vscode.window.showQuickPick(items).then(item => {
    if (!item) return;
    const l = item.label;
    if (l.includes('Connect') && !l.includes('Dis')) connect();
    else if (l.includes('Disconnect')) disconnect();
    else if (l.includes('List Apps')) listApps();
    else if (l.includes('Locale')) sendLocale();
    else if (l.includes('HMR')) triggerHmr();
    else if (l.includes('Refresh')) refreshApp();
    else if (l.includes('Log')) outputChannel.show();
    else if (l.includes('Preview')) vscode.commands.executeCommand('hap.showPreview');
    else if (l.includes('Eval')) evalCommand();
  });
}

async function evalCommand() {
  if (!token) { vscode.window.showWarningMessage('HAP: Connect first'); return; }
  const script = await vscode.window.showInputBox({ prompt: 'JavaScript to eval on device', value: 'document.title' });
  if (!script) return;
  const appId = appList.length > 0 ? appList[0].appId : '';
  const { host, httpPort } = getConfig();
  try {
    const http = require('http');
    const postData = JSON.stringify({ appId, script });
    const data = await new Promise<string>((resolve, reject) => {
      const req = http.request(`http://${host}:${httpPort}/api/v1/ohos/eval`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
      }, (res: { on: (e: string, cb: (d: Buffer) => void) => void }) => {
        let body = '';
        res.on('data', (chunk: Buffer) => { body += chunk; });
        res.on('end', () => resolve(body));
      });
      req.on('error', reject);
      req.setTimeout(12000, () => { req.destroy(); reject(new Error('timeout')); });
      req.write(postData);
      req.end();
    });
    const result = JSON.parse(data);
    log(`Eval result: ${JSON.stringify(result)}`);
    if (result.error) {
      vscode.window.showWarningMessage(`Eval: ${result.error}`);
    } else {
      vscode.window.showInformationMessage(`Result: ${result.result || 'undefined'}`);
    }
    outputChannel.show();
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    log(`Eval error: ${msg}`);
    vscode.window.showErrorMessage(`Eval failed: ${msg}`);
  }
}

async function fetchAppList() {
  if (!token) return;
  const { host, httpPort } = getConfig();
  try {
    const http = require('http');
    const data = await new Promise<string>((resolve, reject) => {
      const req = http.get(`http://${host}:${httpPort}/api/v1/apps`, {
        headers: { Authorization: `Bearer ${token}` },
      }, (res: { on: (e: string, cb: (d: Buffer) => void) => void }) => {
        let body = '';
        res.on('data', (chunk: Buffer) => { body += chunk; });
        res.on('end', () => resolve(body));
      });
      req.on('error', reject);
      req.setTimeout(3000, () => { req.destroy(); reject(new Error('timeout')); });
    });
    appList = JSON.parse(data).apps || [];
    updatePreview();
  } catch {}
}

async function listApps() {
  if (!token) { vscode.window.showWarningMessage('HAP: Connect first'); return; }
  await fetchAppList();
  if (appList.length) {
    const items = appList.map(a => ({ label: a.appId, description: `${a.status} | ${(a.windows || []).join(',')}` }));
    vscode.window.showQuickPick(items, { placeHolder: `${appList.length} apps running` });
  } else {
    vscode.window.showInformationMessage('No apps running');
  }
}

async function sendLocale() {
  const locale = await vscode.window.showInputBox({ placeHolder: 'en, zh-CN, ja', prompt: 'Locale', value: vscode.env.language });
  if (locale && ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'locale', locale }));
    log(`Sent locale: ${locale}`);
    vscode.window.setStatusBarMessage(`$(globe) Locale: ${locale}`, 2000);
  }
}

function showPreviewPanel(context: vscode.ExtensionContext) {
  if (previewPanel) { previewPanel.reveal(vscode.ViewColumn.Beside); updatePreview(); return; }
  previewPanel = vscode.window.createWebviewPanel('hapPreview', 'HAP DevTools', vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
  previewPanel.onDidDispose(() => { previewPanel = null; });
  previewPanel.webview.onDidReceiveMessage((msg: { command: string }) => {
    switch (msg.command) {
      case 'connect': connect(); break;
      case 'disconnect': disconnect(); break;
      case 'refresh': fetchAppList(); break;
      case 'hmr': triggerHmr(); break;
      case 'refreshApp': refreshApp(); break;
    }
  });
  context.subscriptions.push(previewPanel);
  updatePreview();
}

function updatePreview() {
  if (!previewPanel) return;
  const connected = ws?.readyState === WebSocket.OPEN;
  const appRows = appList.map(a => `<tr><td><strong>${a.appId}</strong></td><td><span class="badge ${a.status}">${a.status}</span></td><td>${(a.windows || []).join(', ') || '-'}</td></tr>`).join('');

  previewPanel.webview.html = `<!DOCTYPE html><html><head><style>
body{font-family:var(--vscode-font-family);padding:16px;color:var(--vscode-foreground);background:var(--vscode-editor-background)}
.header{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.dot{width:10px;height:10px;border-radius:50%;display:inline-block}
.dot.on{background:#4caf50}.dot.off{background:#f44336}
h2{margin:0;font-size:16px}
.toolbar{display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap}
button{padding:6px 14px;background:var(--vscode-button-background);color:var(--vscode-button-foreground);border:none;border-radius:4px;cursor:pointer;font-size:12px}
button:hover{background:var(--vscode-button-hoverBackground)}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--vscode-panel-border)}
.badge{padding:2px 8px;border-radius:10px;font-size:11px}
.badge.running{background:#1b5e20;color:#a5d6a7}
.empty{text-align:center;opacity:0.6;padding:24px}
</style></head><body>
<div class="header"><span class="dot ${connected ? 'on' : 'off'}"></span><h2>HAP DevTools</h2><span style="opacity:0.6;font-size:12px">${connected ? 'Connected' : 'Disconnected'}</span></div>
<div class="toolbar">
<button onclick="send('${connected ? 'disconnect' : 'connect'}')">${connected ? 'Disconnect' : 'Connect'}</button>
<button onclick="send('refresh')">Refresh Apps</button>
<button onclick="send('hmr')">Trigger HMR</button>
<button onclick="send('refreshApp')">Reload App</button>
</div>
${appList.length ? `<table><tr><th>App ID</th><th>Status</th><th>Windows</th></tr>${appRows}</table>` : '<div class="empty">No apps detected. Click Refresh.</div>'}
<script>const vscode=acquireVsCodeApi();function send(c){vscode.postMessage({command:c})}</script>
</body></html>`;
}

function readManifest(root: string): object | null {
  try {
    const fs = require('fs');
    const path = require('path');
    const p = path.join(root, 'manifest.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch {}
  return null;
}
