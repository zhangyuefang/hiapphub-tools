import { HiAppHubError, sleep } from './discovery.js';
export class HttpClient {
    constructor(opts) {
        this.baseUrl = opts.baseUrl.replace(/\/$/, '');
        this.token = opts.token;
        this.timeoutMs = opts.timeoutMs ?? 10000;
        this.maxRetries = opts.maxRetries ?? 2;
        this.onTokenExpired = opts.onTokenExpired;
    }
    updateToken(token) {
        this.token = token;
    }
    async get(path) {
        return this.request('GET', path);
    }
    async post(path, body) {
        return this.request('POST', path, body);
    }
    async delete(path) {
        return this.request('DELETE', path);
    }
    async request(method, path, body) {
        let lastError = null;
        for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
            try {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), this.timeoutMs);
                const opts = {
                    method,
                    headers: {
                        'Authorization': `Bearer ${this.token}`,
                        'Content-Type': 'application/json',
                    },
                    signal: controller.signal,
                };
                if (body !== undefined)
                    opts.body = JSON.stringify(body);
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
                let data;
                try {
                    data = JSON.parse(text);
                }
                catch {
                    data = text;
                }
                if (!res.ok) {
                    const errMsg = data?.error?.message || `HTTP ${res.status}`;
                    throw new HiAppHubError(data?.error?.code || 'HTTP_ERROR', errMsg);
                }
                return data;
            }
            catch (e) {
                if (e instanceof HiAppHubError)
                    throw e;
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
