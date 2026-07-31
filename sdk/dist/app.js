import { HiAppHubError } from './discovery.js';
export class AppWindow {
    constructor(client, appId, label) {
        this.client = client;
        this.appId = appId;
        this.label = label;
    }
    path(endpoint) {
        return `/api/v1/apps/${encodeURIComponent(this.appId)}/windows/${encodeURIComponent(this.label)}/${endpoint}`;
    }
    async eval(code) {
        const res = await this.client.post(this.path('eval'), { code });
        return res?.result;
    }
    async bounds() {
        return this.client.get(this.path('bounds'));
    }
    async screenshot() {
        return this.client.get(this.path('screenshot'));
    }
    async resize(width, height) {
        await this.client.post(this.path('resize'), { width, height });
    }
    async move(x, y) {
        await this.client.post(this.path('move'), { x, y });
    }
    async click(selectorOrX, y) {
        if (typeof selectorOrX === 'string') {
            await this.client.post(this.path('click'), { selector: selectorOrX });
        }
        else {
            await this.client.post(this.path('click'), { x: selectorOrX, y });
        }
    }
    async type(selectorOrText, text) {
        if (text !== undefined) {
            await this.client.post(this.path('type'), { selector: selectorOrText, text });
        }
        else {
            await this.client.post(this.path('type'), { text: selectorOrText });
        }
    }
    async scroll(x, y, selector) {
        await this.client.post(this.path('scroll'), { x, y, selector });
    }
    async query(selector, opts) {
        const params = new URLSearchParams({ selector });
        if (opts?.type)
            params.set('type', opts.type);
        if (opts?.includeStyles)
            params.set('includeStyles', 'true');
        return this.client.get(this.path(`dom/query?${params}`));
    }
    async queryAll(selector, opts) {
        const params = new URLSearchParams({ selector });
        if (opts?.limit)
            params.set('limit', String(opts.limit));
        if (opts?.type)
            params.set('type', opts.type);
        return this.client.get(this.path(`dom/query-all?${params}`));
    }
    async waitForSelector(selector, timeout = 5000) {
        try {
            const res = await this.client.post(this.path('wait-for-selector'), { selector, timeout });
            return res.found;
        }
        catch (e) {
            if (e.code === 'TIMEOUT')
                return false;
            throw e;
        }
    }
    async waitForIdle(timeout = 5000) {
        try {
            const res = await this.client.post(this.path('wait-for-idle'), { timeout });
            return res.idle;
        }
        catch (e) {
            if (e.code === 'TIMEOUT')
                return false;
            throw e;
        }
    }
    async dom(maxDepth = 10) {
        return this.client.get(this.path(`dom?maxDepth=${maxDepth}`));
    }
    async snapshot(selector = 'body', maxDepth = 5) {
        return this.client.post(this.path('dom/snapshot'), { selector, maxDepth });
    }
    async performance() {
        return this.client.get(this.path('performance'));
    }
    async accessibility(selector = 'body', maxDepth = 5) {
        const params = new URLSearchParams({ selector, maxDepth: String(maxDepth) });
        return this.client.get(this.path(`accessibility?${params}`));
    }
    async storage(type = 'local', key) {
        const params = new URLSearchParams({ type });
        if (key)
            params.set('key', key);
        return this.client.get(this.path(`storage?${params}`));
    }
    async setStorage(type, key, value) {
        await this.client.post(this.path('storage'), { action: 'set', type, key, value });
    }
    async batch(steps, stopOnError = false) {
        return this.client.post(this.path('batch'), { steps, stopOnError });
    }
}
export class Project {
    constructor(client, appId, manifestPath) {
        this.client = client;
        this.appId = appId;
        this.manifestPath = manifestPath;
    }
    window(label = 'main') {
        return new AppWindow(this.client, this.appId, label);
    }
    async waitReady(timeout = 30000) {
        const start = Date.now();
        while (Date.now() - start < timeout) {
            try {
                const data = await this.client.get(`/api/v1/apps/${encodeURIComponent(this.appId)}`);
                if (data?.status === 'running')
                    return;
            }
            catch { /* not ready yet */ }
            await new Promise(r => setTimeout(r, 500));
        }
        throw new HiAppHubError('TIMEOUT', `Project ${this.appId} not ready within ${timeout}ms`);
    }
    async close() {
        await this.client.delete(`/api/v1/apps/${encodeURIComponent(this.appId)}`);
    }
}
