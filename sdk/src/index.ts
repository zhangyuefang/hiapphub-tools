import { discoverDevTools, ConnectionOptions, HiAppHubError, readPortFile, sleep } from './discovery.js';
import { HttpClient } from './http-client.js';
import { AppWindow, Project } from './app.js';

export { HiAppHubError } from './discovery.js';
export { AppWindow, Project, QueryResult, QueryAllResult, DomElement, WindowBounds } from './app.js';

export interface RunningApp {
  appId: string;
  manifestPath?: string;
  pid?: number;
  devPort?: number;
  status: string;
  windows: string[];
}

export interface HiAppHubOptions extends ConnectionOptions {
  timeoutMs?: number;
}

export interface DevToolsState {
  view: string;
  wsDir: string | null;
  wsName: string | null;
  activeTab: string | null;
  openTabs: string[];
  viteStatus: string;
  vitePid: number | null;
}

export interface DevToolsProjectInfo {
  id: string;
  type: string;
  isOpen: boolean;
  isActive: boolean;
  viteRunning: boolean;
}

export interface DevToolsProjectList {
  workspace: string | null;
  projects: DevToolsProjectInfo[];
}

export class HiAppHub {
  private client: HttpClient;
  private portFilePath: string;

  private constructor(client: HttpClient, portFilePath: string) {
    this.client = client;
    this.portFilePath = portFilePath;
  }

  static async connect(opts?: HiAppHubOptions): Promise<HiAppHub> {
    const portData = await discoverDevTools(opts);
    const portFile = opts?.devtoolsPortFile || (await import('path')).join((await import('os')).homedir(), '.hiapphub', 'devtools.port');
    const client = new HttpClient({
      baseUrl: `http://127.0.0.1:${portData.port}`,
      token: portData.token,
      timeoutMs: opts?.timeoutMs ?? 10000,
      maxRetries: opts?.maxRetries ?? 2,
      onTokenExpired: async () => {
        const data = await readPortFile(portFile);
        if (data) client.updateToken(data.token);
      },
    });
    return new HiAppHub(client, portFile);
  }

  async refreshToken(): Promise<void> {
    const data = await readPortFile(this.portFilePath);
    if (data) this.client.updateToken(data.token);
  }

  async apps(): Promise<RunningApp[]> {
    const res = await this.client.get<{ apps: RunningApp[] }>('/api/v1/apps');
    return res.apps;
  }

  async app(appId: string): Promise<Project> {
    const apps = await this.apps();
    const found = apps.find(a => a.appId === appId);
    if (!found) throw new HiAppHubError('NOT_FOUND', `App ${appId} not running`);
    return new Project(this.client, found.appId, found.manifestPath);
  }

  async openProject(projectDir: string): Promise<Project> {
    const res = await this.client.post<{ appId: string }>('/api/v1/projects/start', { projectDir });
    const project = new Project(this.client, res.appId);
    return project;
  }

  window(appId: string, label = 'main'): AppWindow {
    return new AppWindow(this.client, appId, label);
  }

  async waitForApp(appId: string, timeout = 30000): Promise<Project> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const apps = await this.apps();
      const found = apps.find(a => a.appId === appId);
      if (found) return new Project(this.client, found.appId, found.manifestPath);
      await sleep(500);
    }
    throw new HiAppHubError('TIMEOUT', `App ${appId} not found within ${timeout}ms`);
  }

  async devtoolsState(): Promise<DevToolsState> {
    return this.client.get('/api/v1/devtools/state');
  }

  async devtoolsProjects(): Promise<DevToolsProjectList> {
    return this.client.get('/api/v1/devtools/projects');
  }

  async openWorkspace(dir: string): Promise<{ name: string; projects: string[] }> {
    return this.client.post('/api/v1/devtools/workspace/open', { dir });
  }

  async createWorkspace(dir: string, name: string): Promise<{ created: boolean }> {
    return this.client.post('/api/v1/devtools/workspace/create', { dir, name });
  }

  async closeWorkspace(): Promise<{ closed: boolean }> {
    return this.client.post('/api/v1/devtools/workspace/close', {});
  }

  async addProjectToWorkspace(id: string, type: string): Promise<{ success: boolean }> {
    return this.client.post('/api/v1/devtools/project/add', { id, type });
  }

  async openProjectTab(id: string): Promise<{ success: boolean }> {
    return this.client.post('/api/v1/devtools/project/open', { id });
  }

  async closeProjectTab(id: string): Promise<{ success: boolean }> {
    return this.client.post('/api/v1/devtools/project/close', { id });
  }

  async startProjectVite(id?: string): Promise<{ success: boolean }> {
    return this.client.post('/api/v1/devtools/project/start', id ? { id } : {});
  }

  async stopProjectVite(id?: string): Promise<{ success: boolean }> {
    return this.client.post('/api/v1/devtools/project/stop', id ? { id } : {});
  }
}

export default HiAppHub;
