import { ConnectionOptions } from './discovery.js';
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
export declare class HiAppHub {
    private client;
    private portFilePath;
    private constructor();
    static connect(opts?: HiAppHubOptions): Promise<HiAppHub>;
    refreshToken(): Promise<void>;
    apps(): Promise<RunningApp[]>;
    app(appId: string): Promise<Project>;
    openProject(projectDir: string): Promise<Project>;
    window(appId: string, label?: string): AppWindow;
    waitForApp(appId: string, timeout?: number): Promise<Project>;
    devtoolsState(): Promise<DevToolsState>;
    devtoolsProjects(): Promise<DevToolsProjectList>;
    openWorkspace(dir: string): Promise<{
        name: string;
        projects: string[];
    }>;
    createWorkspace(dir: string, name: string): Promise<{
        created: boolean;
    }>;
    closeWorkspace(): Promise<{
        closed: boolean;
    }>;
    addProjectToWorkspace(id: string, type: string): Promise<{
        success: boolean;
    }>;
    openProjectTab(id: string): Promise<{
        success: boolean;
    }>;
    closeProjectTab(id: string): Promise<{
        success: boolean;
    }>;
    startProjectVite(id?: string): Promise<{
        success: boolean;
    }>;
    stopProjectVite(id?: string): Promise<{
        success: boolean;
    }>;
}
export default HiAppHub;
