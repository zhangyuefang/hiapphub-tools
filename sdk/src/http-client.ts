import { HiAppHubError, sleep } from './discovery.js';

export interface HttpClientOptions {
  baseUrl: string;
  token: string;
  timeoutMs?: number;
  maxRetries?: number;
  onTokenExpired?: () => Promise<void>;
}

export interface ApiResponse<T = any> {
  status: number;
  data: T;
}

export class HttpClient {
  private baseUrl: string;
  private token: string;
  private timeoutMs: number;
  private maxRetries: number;
  private onTokenExpired?: () => Promise<void>;

  constructor(opts: HttpClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.token = opts.token;
    this.timeoutMs = opts.timeoutMs ?? 10000;
    this.maxRetries = opts.maxRetries ?? 2;
    this.onTokenExpired = opts.onTokenExpired;
  }

  updateToken(token: string) {
    this.token = token;
  }

  async get<T = any>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }

  async post<T = any>(path: string, body?: any): Promise<T> {
    return this.request<T>('POST', path, body);
  }

  async delete<T = any>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  private async request<T>(method: string, path: string, body?: any): Promise<T> {
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);

        const opts: RequestInit = {
          method,
          headers: {
            'Authorization': `Bearer ${this.token}`,
            'Content-Type': 'application/json',
          },
          signal: controller.signal,
        };
        if (body !== undefined) opts.body = JSON.stringify(body);

        const res = await fetch(`${this.baseUrl}${path}`, opts);
        clearTimeout(timer);

        if (res.status === 401 && attempt < this.maxRetries) {
          if (this.onTokenExpired) {
            await this.onTokenExpired();
          }
          lastError = new HiAppHubError('UNAUTHORIZED', 'Token expired or invalid');
          await sleep(200);
          continue;
        }

        if (res.status === 429 && attempt < this.maxRetries) {
          lastError = new HiAppHubError('RATE_LIMITED', 'Too many requests');
          await sleep(1000 * (attempt + 1));
          continue;
        }

        const text = await res.text();
        let data: any;
        try { data = JSON.parse(text); } catch { data = text; }

        if (!res.ok) {
          const errMsg = data?.error?.message || `HTTP ${res.status}`;
          throw new HiAppHubError(data?.error?.code || 'HTTP_ERROR', errMsg);
        }

        return data as T;
      } catch (e: any) {
        if (e instanceof HiAppHubError) throw e;
        lastError = e;
        if (e.name === 'AbortError') {
          throw new HiAppHubError('TIMEOUT', `Request timed out: ${method} ${path}`);
        }
        if (attempt < this.maxRetries) {
          await sleep(300 * (attempt + 1));
          continue;
        }
      }
    }

    throw lastError || new HiAppHubError('NETWORK_ERROR', 'Request failed');
  }
}
