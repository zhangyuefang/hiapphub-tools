import { HttpClient } from './http-client.js';
import { HiAppHubError } from './discovery.js';

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DomElement {
  tagName: string;
  className: string;
  textContent: string;
  boundingRect: { x: number; y: number; width: number; height: number };
  attributes: Record<string, string>;
  computedStyle?: Record<string, string>;
}

export interface QueryResult {
  found: boolean;
  element?: DomElement;
}

export interface QueryAllResult {
  count: number;
  elements: DomElement[];
}

export class AppWindow {
  constructor(
    private client: HttpClient,
    private appId: string,
    private label: string
  ) {}

  private path(endpoint: string): string {
    return `/api/v1/apps/${encodeURIComponent(this.appId)}/windows/${encodeURIComponent(this.label)}/${endpoint}`;
  }

  async eval(code: string): Promise<any> {
    const res = await this.client.post<{ result?: any }>(this.path('eval'), { code });
    return res?.result;
  }

  async bounds(): Promise<WindowBounds> {
    return this.client.get<WindowBounds>(this.path('bounds'));
  }

  async screenshot(): Promise<{ format: string; data: string }> {
    return this.client.get(this.path('screenshot'));
  }

  async resize(width: number, height: number): Promise<void> {
    await this.client.post(this.path('resize'), { width, height });
  }

  async move(x: number, y: number): Promise<void> {
    await this.client.post(this.path('move'), { x, y });
  }

  async click(selector: string): Promise<void>;
  async click(x: number, y: number): Promise<void>;
  async click(selectorOrX: string | number, y?: number): Promise<void> {
    if (typeof selectorOrX === 'string') {
      await this.client.post(this.path('click'), { selector: selectorOrX });
    } else {
      await this.client.post(this.path('click'), { x: selectorOrX, y });
    }
  }

  async type(selector: string, text: string): Promise<void>;
  async type(text: string): Promise<void>;
  async type(selectorOrText: string, text?: string): Promise<void> {
    if (text !== undefined) {
      await this.client.post(this.path('type'), { selector: selectorOrText, text });
    } else {
      await this.client.post(this.path('type'), { text: selectorOrText });
    }
  }

  async scroll(x: number, y: number, selector?: string): Promise<void> {
    await this.client.post(this.path('scroll'), { x, y, selector });
  }

  async query(selector: string, opts?: { type?: string; includeStyles?: boolean }): Promise<QueryResult> {
    const params = new URLSearchParams({ selector });
    if (opts?.type) params.set('type', opts.type);
    if (opts?.includeStyles) params.set('includeStyles', 'true');
    return this.client.get(this.path(`dom/query?${params}`));
  }

  async queryAll(selector: string, opts?: { limit?: number; type?: string }): Promise<QueryAllResult> {
    const params = new URLSearchParams({ selector });
    if (opts?.limit) params.set('limit', String(opts.limit));
    if (opts?.type) params.set('type', opts.type);
    return this.client.get(this.path(`dom/query-all?${params}`));
  }

  async waitForSelector(selector: string, timeout = 5000): Promise<boolean> {
    try {
      const res = await this.client.post<{ found: boolean }>(this.path('wait-for-selector'), { selector, timeout });
      return res.found;
    } catch (e: any) {
      if (e.code === 'TIMEOUT') return false;
      throw e;
    }
  }

  async waitForIdle(timeout = 5000): Promise<boolean> {
    try {
      const res = await this.client.post<{ idle: boolean }>(this.path('wait-for-idle'), { timeout });
      return res.idle;
    } catch (e: any) {
      if (e.code === 'TIMEOUT') return false;
      throw e;
    }
  }

  async dom(maxDepth = 10): Promise<any> {
    return this.client.get(this.path(`dom?maxDepth=${maxDepth}`));
  }

  async snapshot(selector = 'body', maxDepth = 5): Promise<any> {
    return this.client.post(this.path('dom/snapshot'), { selector, maxDepth });
  }

  async performance(): Promise<any> {
    return this.client.get(this.path('performance'));
  }

  async accessibility(selector = 'body', maxDepth = 5): Promise<any> {
    const params = new URLSearchParams({ selector, maxDepth: String(maxDepth) });
    return this.client.get(this.path(`accessibility?${params}`));
  }

  async storage(type: 'local' | 'session' | 'cookie' = 'local', key?: string): Promise<any> {
    const params = new URLSearchParams({ type });
    if (key) params.set('key', key);
    return this.client.get(this.path(`storage?${params}`));
  }

  async setStorage(type: 'local' | 'session' | 'cookie', key: string, value: string): Promise<void> {
    await this.client.post(this.path('storage'), { action: 'set', type, key, value });
  }

  async batch(steps: Array<{ action: string; [k: string]: any }>, stopOnError = false): Promise<{ results: any[]; aborted: boolean }> {
    return this.client.post(this.path('batch'), { steps, stopOnError });
  }
}

export class Project {
  constructor(
    private client: HttpClient,
    public readonly appId: string,
    public readonly manifestPath?: string
  ) {}

  window(label = 'main'): AppWindow {
    return new AppWindow(this.client, this.appId, label);
  }

  async waitReady(timeout = 30000): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try {
        const data = await this.client.get(`/api/v1/apps/${encodeURIComponent(this.appId)}`);
        if (data?.status === 'running') return;
      } catch { /* not ready yet */ }
      await new Promise(r => setTimeout(r, 500));
    }
    throw new HiAppHubError('TIMEOUT', `Project ${this.appId} not ready within ${timeout}ms`);
  }

  async close(): Promise<void> {
    await this.client.delete(`/api/v1/apps/${encodeURIComponent(this.appId)}`);
  }
}
