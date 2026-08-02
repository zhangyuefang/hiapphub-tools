import * as vscode from 'vscode';
import WebSocket from 'ws';

let ws: WebSocket | null = null;
let token: string = '';
let statusBar: vscode.StatusBarItem;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let outputChannel: vscode.OutputChannel;
let logChannel: vscode.OutputChannel;
let previewPanel: vscode.WebviewPanel | null = null;
let appList: AppInfo[] = [];
let consolePollers: Map<string, ReturnType<typeof setInterval>> = new Map();

interface AppInfo {
  appId: string;
  status: string;
  windows?: string[];
}

interface LogEntry {
  level: string;
  source: string;
  message: string;
  timestamp: number;
}

export function activate(context: vscode.ExtensionContext) {
  outputChannel = vscode.window.createOutputChannel('HAP DevTools');
  logChannel = vscode.window.createOutputChannel('HAP App Logs');
  context.subscriptions.push(outputChannel, logChannel);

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
    vscode.commands.registerCommand('hap.showAppLogs', () => logChannel.show()),
    vscode.commands.registerCommand('hap.showPreview', () => showPreviewPanel(context)),
    vscode.commands.registerCommand('hap.refreshApp', () => refreshApp()),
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

function appLog(entry: LogEntry) {
  const ts = new Date(entry.timestamp).toLocaleTimeString();
  const prefix = entry.level === 'error' ? '❌' : entry.level === 'warn' ? '⚠️' : 'ℹ️';
  logChannel.appendLine(`[${ts}] ${prefix} [${entry.source}] ${entry.message}`);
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

    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
    ws!.send(JSON.stringify({
      type: 'register',
      role: 'plugin',
      manifest: readManifest(root),
      root,
      port: 0,
    }));
    log(`Registered as plugin (root: ${root})`);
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
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  stopAllConsolePollers();
  ws?.close();
  ws = null;
  token = '';
  statusBar.text = '$(plug) HAP';
  statusBar.tooltip = 'Disconnected';
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, 5000);
}

function handleMessage(msg: { type?: string; [key: string]: unknown }) {
  switch (msg.type) {
    case 'token':
      token = (msg.token as string) || '';
      log(`Token received (${token.length} chars)`);
      fetchAppList();
      break;
    case 'custom':
      handleCustomEvent(msg);
      break;
    case 'locale':
      log(`Locale changed: ${msg.locale}`);
      break;
    case 'log':
      handleLogMessage(msg);
      break;
    case 'app:started':
    case 'app:stopped':
      fetchAppList();
      break;
  }
}

function handleLogMessage(msg: { [key: string]: unknown }) {
  const entry: LogEntry = {
    level: (msg.level as string) || 'info',
    source: (msg.source as string) || 'app',
    message: (msg.message as string) || JSON.stringify(msg.data || ''),
    timestamp: (msg.timestamp as number) || Date.now(),
  };
  appLog(entry);
  updatePreview();
}

function handleCustomEvent(msg: { event?: string; data?: unknown; [key: string]: unknown }) {
  const event = (msg as { event?: string }).event;
  if (!event) return;

  if (event === 'hap:hmr:update') {
    const d = msg.data as { file?: string } | undefined;
    if (d?.file) {
      log(`HMR: ${d.file}`);
      vscode.window.setStatusBarMessage(`$(sync~spin) HMR: ${d.file}`, 2000);
    }
  } else if (event === 'hap:manifest:changed') {
    log('Manifest changed on DevTools');
    fetchAppList();
  } else if (event === 'hap:log') {
    const d = msg.data as { level?: string; source?: string; message?: string } | undefined;
    if (d) {
      appLog({ level: d.level || 'info', source: d.source || 'app', message: d.message || '', timestamp: Date.now() });
    }
  } else if (event === 'hap:hmr:done') {
    vscode.window.setStatusBarMessage('$(check) HMR complete', 2000);
  } else {
    log(`Event: ${event}`);
  }
}

function triggerHmr() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    vscode.window.showWarningMessage('HAP: Not connected');
    return;
  }
  const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
  ws.send(JSON.stringify({
    type: 'custom',
    event: 'hap:hmr:trigger',
    data: { root, timestamp: Date.now() },
  }));
  log('HMR triggered');
  vscode.window.setStatusBarMessage('$(sync~spin) HMR triggered...', 3000);
}

function refreshApp() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    vscode.window.showWarningMessage('HAP: Not connected');
    return;
  }
  ws.send(JSON.stringify({
    type: 'custom',
    event: 'hap:app:refresh',
    data: { timestamp: Date.now() },
  }));
  log('App refresh sent');
  vscode.window.setStatusBarMessage('$(sync) Refreshing app...', 2000);
}

async function openAppOnDevice(appId: string) {
  if (!token) {
    vscode.window.showWarningMessage('HAP: No token. Connect first.');
    return;
  }
  const app = appList.find(a => a.appId === appId);
  const windows = app?.windows?.join(', ') || 'none';
  const status = app?.status || 'unknown';
  
  const action = await vscode.window.showInformationMessage(
    `${appId} | Status: ${status} | Windows: ${windows}`,
    'Eval JS', 'Console Start', 'Refresh List'
  );
  
  if (action === 'Eval JS') {
    const script = await vscode.window.showInputBox({ prompt: 'JavaScript to eval', value: 'document.title' });
    if (script) {
      await evalOnApp(appId, script);
    }
  } else if (action === 'Console Start') {
    await startConsole(appId);
  } else if (action === 'Refresh List') {
    await fetchAppList();
  }
}

async function evalOnApp(appId: string, script: string) {
  const { host, httpPort } = getConfig();
  try {
    const http = require('http');
    const postData = JSON.stringify({ script });
    const url = `http://${host}:${httpPort}/api/v1/apps/${appId}/windows/main/eval`;
    const data = await new Promise<string>((resolve, reject) => {
      const req = http.request(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) },
      }, (res: { on: (e: string, cb: (d: Buffer) => void) => void }) => {
        let body = '';
        res.on('data', (chunk: Buffer) => { body += chunk; });
        res.on('end', () => resolve(body));
      });
      req.on('error', reject);
      req.setTimeout(5000, () => { req.destroy(); reject(new Error('timeout')); });
      req.write(postData);
      req.end();
    });
    log(`Eval [${appId}]: ${data}`);
    outputChannel.show();
  } catch (e: unknown) {
    log(`Eval error: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function startConsole(appId: string) {
  const { host, httpPort } = getConfig();
  try {
    const http = require('http');
    const url = `http://${host}:${httpPort}/api/v1/apps/${appId}/windows/main/console/start`;
    await new Promise<string>((resolve, reject) => {
      const req = http.request(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
        (res: { on: (e: string, cb: (d: Buffer) => void) => void }) => {
          let body = '';
          res.on('data', (chunk: Buffer) => { body += chunk; });
          res.on('end', () => resolve(body));
        });
      req.on('error', reject);
      req.end();
    });
    log(`Console started for ${appId}`);
    startConsolePoller(appId);
    logChannel.show();
    vscode.window.setStatusBarMessage(`$(terminal) Console active: ${appId}`, 3000);
  } catch (e: unknown) {
    log(`Console start error: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function startConsolePoller(appId: string) {
  if (consolePollers.has(appId)) return;
  const { host, httpPort } = getConfig();
  const http = require('http');
  let lastIndex = 0;
  
  const poller = setInterval(async () => {
    if (!token) { stopConsolePoller(appId); return; }
    try {
      const url = `http://${host}:${httpPort}/api/v1/apps/${appId}/windows/main/console/logs`;
      const data = await new Promise<string>((resolve, reject) => {
        const req = http.get(url, { headers: { Authorization: `Bearer ${token}` } },
          (res: { on: (e: string, cb: (d: Buffer) => void) => void }) => {
            let body = '';
            res.on('data', (chunk: Buffer) => { body += chunk; });
            res.on('end', () => resolve(body));
          });
        req.on('error', reject);
        req.setTimeout(3000, () => { req.destroy(); reject(new Error('timeout')); });
      });
      const parsed = JSON.parse(data);
      const logs: Array<{ level?: string; args?: string[]; timestamp?: number }> = parsed.logs || [];
      const newLogs = logs.slice(lastIndex);
      lastIndex = logs.length;
      for (const entry of newLogs) {
        const ts = entry.timestamp ? new Date(entry.timestamp).toLocaleTimeString() : '';
        const level = (entry.level || 'log').toUpperCase();
        const msg = (entry.args || []).join(' ');
        logChannel.appendLine(`[${ts}] [${level}] [${appId}] ${msg}`);
      }
    } catch {}
  }, 2000);
  
  consolePollers.set(appId, poller);
}

function stopConsolePoller(appId: string) {
  const poller = consolePollers.get(appId);
  if (poller) { clearInterval(poller); consolePollers.delete(appId); }
}

function stopAllConsolePollers() {
  for (const [, poller] of consolePollers) { clearInterval(poller); }
  consolePollers.clear();
}

function setupFileWatcher(context: vscode.ExtensionContext) {
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{ts,tsx,js,jsx,css,html,json}');
  watcher.onDidChange((uri) => {
    const { hmrEnabled } = getConfig();
    if (hmrEnabled && ws?.readyState === WebSocket.OPEN) {
      const relativePath = vscode.workspace.asRelativePath(uri);
      ws.send(JSON.stringify({
        type: 'custom',
        event: 'hap:file:changed',
        data: { file: relativePath, uri: uri.fsPath, timestamp: Date.now() },
      }));
    }
  });
  context.subscriptions.push(watcher);
}

function showStatus() {
  const connected = ws?.readyState === WebSocket.OPEN;
  const { host, wsPort } = getConfig();
  const items: vscode.QuickPickItem[] = [
    { label: connected ? '$(check) Connected' : '$(x) Disconnected', description: `${host}:${wsPort}` },
    { label: '$(plug) Connect', description: 'Connect to DevTools' },
    { label: '$(debug-disconnect) Disconnect', description: 'Close connection' },
    { label: '$(output) Show Log', description: 'DevTools log' },
    { label: '$(output) Show App Logs', description: 'App console output' },
    { label: '$(list-flat) List Apps', description: 'Query running apps' },
    { label: '$(globe) Set Locale', description: 'Send locale' },
    { label: '$(sync) Trigger HMR', description: 'Force hot reload' },
    { label: '$(refresh) Refresh App', description: 'Reload running app' },
    { label: '$(preview) Preview Panel', description: 'App debug dashboard' },
  ];
  vscode.window.showQuickPick(items).then(item => {
    if (!item) return;
    const l = item.label;
    if (l.includes('Connect') && !l.includes('Dis')) connect();
    else if (l.includes('Disconnect')) disconnect();
    else if (l.includes('Show Log') && l.includes('App')) logChannel.show();
    else if (l.includes('Show Log')) outputChannel.show();
    else if (l.includes('List Apps')) listApps();
    else if (l.includes('Locale')) sendLocale();
    else if (l.includes('HMR')) triggerHmr();
    else if (l.includes('Refresh')) refreshApp();
    else if (l.includes('Preview')) vscode.commands.executeCommand('hap.showPreview');
  });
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
    const parsed = JSON.parse(data);
    appList = parsed.apps || [];
    updatePreview();
  } catch {}
}

async function listApps() {
  if (!token) {
    vscode.window.showWarningMessage('HAP: No token. Connect first.');
    return;
  }
  await fetchAppList();
  if (appList.length) {
    const items = appList.map(a => ({ label: a.appId, description: a.status }));
    vscode.window.showQuickPick(items, { placeHolder: 'Running apps' });
  } else {
    vscode.window.showInformationMessage('No apps running');
  }
}

async function sendLocale() {
  const locale = await vscode.window.showInputBox({
    placeHolder: 'en, zh-CN, ja, etc.',
    prompt: 'Enter locale to send to DevTools',
    value: vscode.env.language,
  });
  if (locale && ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'locale', locale }));
    log(`Sent locale: ${locale}`);
  }
}

function showPreviewPanel(context: vscode.ExtensionContext) {
  if (previewPanel) {
    previewPanel.reveal(vscode.ViewColumn.Beside);
    updatePreview();
    return;
  }

  previewPanel = vscode.window.createWebviewPanel(
    'hapPreview',
    'HAP DevTools',
    vscode.ViewColumn.Beside,
    { enableScripts: true, retainContextWhenHidden: true }
  );

  previewPanel.onDidDispose(() => { previewPanel = null; });

  previewPanel.webview.onDidReceiveMessage((msg: { command: string; appId?: string }) => {
    switch (msg.command) {
      case 'connect': connect(); break;
      case 'disconnect': disconnect(); break;
      case 'refresh': fetchAppList(); break;
      case 'hmr': triggerHmr(); break;
      case 'refreshApp': refreshApp(); break;
      case 'openApp':
        if (msg.appId) {
          openAppOnDevice(msg.appId);
        }
        break;
    }
  });

  context.subscriptions.push(previewPanel);
  updatePreview();
}

function updatePreview() {
  if (!previewPanel) return;
  const connected = ws?.readyState === WebSocket.OPEN;
  previewPanel.webview.html = getPreviewHtml(connected, appList);
}

function getPreviewHtml(connected: boolean, apps: AppInfo[]): string {
  const appRows = apps.map(a => `
    <tr>
      <td><strong>${a.appId}</strong></td>
      <td><span class="badge ${a.status === 'running' ? 'running' : 'stopped'}">${a.status}</span></td>
      <td>${(a.windows || []).join(', ') || '-'}</td>
      <td><button onclick="send('openApp','${a.appId}')">Details</button></td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html>
<head>
<style>
  body { font-family: var(--vscode-font-family); padding: 16px; color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  .header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .status-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .status-dot.on { background: #4caf50; }
  .status-dot.off { background: #f44336; }
  h2 { margin: 0; font-size: 16px; }
  .toolbar { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
  button { padding: 4px 12px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; border-radius: 3px; cursor: pointer; font-size: 12px; }
  button:hover { background: var(--vscode-button-hoverBackground); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--vscode-panel-border); }
  th { font-weight: 600; opacity: 0.8; }
  .badge { padding: 2px 8px; border-radius: 10px; font-size: 11px; }
  .badge.running { background: #1b5e20; color: #a5d6a7; }
  .badge.stopped { background: #b71c1c; color: #ef9a9a; }
  .empty { text-align: center; opacity: 0.6; padding: 24px; }
</style>
</head>
<body>
  <div class="header">
    <span class="status-dot ${connected ? 'on' : 'off'}"></span>
    <h2>HAP DevTools</h2>
    <span style="opacity:0.6;font-size:12px">${connected ? 'Connected' : 'Disconnected'}</span>
  </div>
  <div class="toolbar">
    <button onclick="send('${connected ? 'disconnect' : 'connect'}')">${connected ? 'Disconnect' : 'Connect'}</button>
    <button onclick="send('refresh')">Refresh</button>
    <button onclick="send('hmr')">Trigger HMR</button>
    <button onclick="send('refreshApp')">Reload App</button>
  </div>
  <h3 style="font-size:14px;margin:12px 0 8px">Running Apps</h3>
  ${apps.length ? `<table><tr><th>App</th><th>Status</th><th>Windows</th><th></th></tr>${appRows}</table>` : '<div class="empty">No apps detected</div>'}
  <script>
    const vscode = acquireVsCodeApi();
    function send(command, appId) { vscode.postMessage({ command, appId }); }
  </script>
</body>
</html>`;
}

function readManifest(root: string): object | null {
  try {
    const fs = require('fs');
    const path = require('path');
    const p = path.join(root, 'manifest.json');
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf-8'));
    }
  } catch {}
  return null;
}

export function sendToDevTools(msg: object) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

export function getToken(): string {
  return token;
}
