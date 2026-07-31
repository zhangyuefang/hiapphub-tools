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
export declare class HttpClient {
    private baseUrl;
    private token;
    private timeoutMs;
    private maxRetries;
    private onTokenExpired?;
    constructor(opts: HttpClientOptions);
    updateToken(token: string): void;
    get<T = any>(path: string): Promise<T>;
    post<T = any>(path: string, body?: any): Promise<T>;
    delete<T = any>(path: string): Promise<T>;
    private request;
}
