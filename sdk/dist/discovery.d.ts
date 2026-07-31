export interface PortFileData {
    port: number;
    token: string;
}
export interface ConnectionOptions {
    devtoolsPortFile?: string;
    shellPortFile?: string;
    maxRetries?: number;
    retryDelayMs?: number;
}
export declare function readPortFile(path: string): Promise<PortFileData | null>;
export declare function discoverDevTools(opts?: ConnectionOptions): Promise<PortFileData>;
export declare function sleep(ms: number): Promise<void>;
export declare class HiAppHubError extends Error {
    code: string;
    constructor(code: string, message: string);
}
