import { discoverDevTools, HiAppHubError, readPortFile, sleep } from './discovery.js';
import { HttpClient } from './http-client.js';
import { AppWindow, Project } from './app.js';
export { HiAppHubError } from './discovery.js';
export { AppWindow, Project } from './app.js';
export class HiAppHub {
    constructor(client, portFilePath) {
        this.client = client;
        this.portFilePath = portFilePath;
    }
    static async connect(opts) {
        const portData = await discoverDevTools(opts);
        const portFile = opts?.devtoolsPortFile || (await import('path')).join((await import('os')).homedir(), '.hiapphub', 'devtools.port');
        const client = new HttpClient({
            baseUrl: `http://127.0.0.1:${portData.port}`,
            token: portData.token,
            timeoutMs: opts?.timeoutMs ?? 10000,
            maxRetries: opts?.maxRetries ?? 2,
            onTokenExpired: async () => {
                const data = await readPortFile(portFile);
                if (data)
                    client.updateToken(data.token);
            },
        });
        return new HiAppHub(client, portFile);
    }
    async refreshToken() {
        const data = await readPortFile(this.portFilePath);
        if (data)
            this.client.updateToken(data.token);
    }
    async apps() {
        const res = await this.client.get('/api/v1/apps');
        return res.apps;
    }
    async app(appId) {
        const apps = await this.apps();
        const found = apps.find(a => a.appId === appId);
        if (!found)
            throw new HiAppHubError('NOT_FOUND', `App ${appId} not running`);
        return new Project(this.client, found.appId, found.manifestPath);
    }
    async openProject(projectDir) {
        const res = await this.client.post('/api/v1/projects/start', { projectDir });
        const project = new Project(this.client, res.appId);
        return project;
    }
    window(appId, label = 'main') {
        return new AppWindow(this.client, appId, label);
    }
    async waitForApp(appId, timeout = 30000) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            const apps = await this.apps();
            const found = apps.find(a => a.appId === appId);
            if (found)
                return new Project(this.client, found.appId, found.manifestPath);
            await sleep(500);
        }
        throw new HiAppHubError('TIMEOUT', `App ${appId} not found within ${timeout}ms`);
    }
    async devtoolsState() {
        return this.client.get('/api/v1/devtools/state');
    }
    async devtoolsProjects() {
        return this.client.get('/api/v1/devtools/projects');
    }
    async openWorkspace(dir) {
        return this.client.post('/api/v1/devtools/workspace/open', { dir });
    }
    async createWorkspace(dir, name) {
        return this.client.post('/api/v1/devtools/workspace/create', { dir, name });
    }
    async closeWorkspace() {
        return this.client.post('/api/v1/devtools/workspace/close', {});
    }
    async addProjectToWorkspace(id, type) {
        return this.client.post('/api/v1/devtools/project/add', { id, type });
    }
    async openProjectTab(id) {
        return this.client.post('/api/v1/devtools/project/open', { id });
    }
    async closeProjectTab(id) {
        return this.client.post('/api/v1/devtools/project/close', { id });
    }
    async startProjectVite(id) {
        return this.client.post('/api/v1/devtools/project/start', id ? { id } : {});
    }
    async stopProjectVite(id) {
        return this.client.post('/api/v1/devtools/project/stop', id ? { id } : {});
    }
}
export default HiAppHub;
