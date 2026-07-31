import { HttpClient } from './http-client.js';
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
    boundingRect: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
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
export declare class AppWindow {
    private client;
    private appId;
    private label;
    constructor(client: HttpClient, appId: string, label: string);
    private path;
    eval(code: string): Promise<any>;
    bounds(): Promise<WindowBounds>;
    screenshot(): Promise<{
        format: string;
        data: string;
    }>;
    resize(width: number, height: number): Promise<void>;
    move(x: number, y: number): Promise<void>;
    click(selector: string): Promise<void>;
    click(x: number, y: number): Promise<void>;
    type(selector: string, text: string): Promise<void>;
    type(text: string): Promise<void>;
    scroll(x: number, y: number, selector?: string): Promise<void>;
    query(selector: string, opts?: {
        type?: string;
        includeStyles?: boolean;
    }): Promise<QueryResult>;
    queryAll(selector: string, opts?: {
        limit?: number;
        type?: string;
    }): Promise<QueryAllResult>;
    waitForSelector(selector: string, timeout?: number): Promise<boolean>;
    waitForIdle(timeout?: number): Promise<boolean>;
    dom(maxDepth?: number): Promise<any>;
    snapshot(selector?: string, maxDepth?: number): Promise<any>;
    performance(): Promise<any>;
    accessibility(selector?: string, maxDepth?: number): Promise<any>;
    storage(type?: 'local' | 'session' | 'cookie', key?: string): Promise<any>;
    setStorage(type: 'local' | 'session' | 'cookie', key: string, value: string): Promise<void>;
    batch(steps: Array<{
        action: string;
        [k: string]: any;
    }>, stopOnError?: boolean): Promise<{
        results: any[];
        aborted: boolean;
    }>;
}
export declare class Project {
    private client;
    readonly appId: string;
    readonly manifestPath?: string | undefined;
    constructor(client: HttpClient, appId: string, manifestPath?: string | undefined);
    window(label?: string): AppWindow;
    waitReady(timeout?: number): Promise<void>;
    close(): Promise<void>;
}
