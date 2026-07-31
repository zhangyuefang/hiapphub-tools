interface FileSystem {
    readFile(path: string): Promise<string>;
    writeFile(path: string, content: string): Promise<void>;
    mkdir(path: string, opts?: {
        recursive?: boolean;
    }): Promise<void>;
    exists(path: string): Promise<boolean>;
    readDir(path: string): Promise<string[]>;
    copyFile?(src: string, dest: string): Promise<void>;
    stat?(path: string): Promise<{
        isDirectory: boolean;
        isFile: boolean;
    }>;
    unlink?(path: string): Promise<void>;
    rmdir?(path: string): Promise<void>;
}
interface TemplateEntry {
    version: string;
    min_sdk: string;
    max_sdk: string;
    checksum: string;
    archive: string;
    breaking_changes?: string[];
}
interface Registry {
    version: string;
    updated_at: string;
    templates: Record<string, TemplateEntry>;
    channels: Record<string, {
        ref: string;
    }>;
}
interface LocalManifest {
    sdk_version: string;
    templates: Record<string, {
        version: string;
        path: string;
        cached_at: string;
    }>;
    last_check: string;
}
interface TemplateContext {
    name: string;
    id: string;
    description?: string;
    author?: string;
    type: 'workspace' | 'hap' | 'hpl';
    uuid: string;
    crate_name?: string;
    framework?: string;
    typescript?: boolean;
    [key: string]: unknown;
}
interface UpgradeInfo {
    template: string;
    current: string;
    available: string;
    compatible: boolean;
    breaking_changes?: string[];
}
interface TemplateField {
    key: string;
    label: string;
    type: 'text' | 'select' | 'boolean';
    required?: boolean;
    default?: string | boolean;
    options?: {
        value: string;
        label: string;
    }[];
    validate?: string;
}
interface TemplateSchema {
    fields: TemplateField[];
}
interface TemplateEngineOptions {
    fs: FileSystem;
    cacheDir: string;
    registryUrl: string;
    sdkVersion: string;
    offline?: boolean;
    channel?: 'stable' | 'beta';
    fallbackTemplateDir?: string;
    extractArchive?: (archivePath: string, targetDir: string) => Promise<void>;
    downloadFile?: (url: string, destPath: string) => Promise<void>;
}

export type { FileSystem as F, LocalManifest as L, Registry as R, TemplateEngineOptions as T, UpgradeInfo as U, TemplateContext as a, TemplateSchema as b, TemplateEntry as c, TemplateField as d };
