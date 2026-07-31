import { T as TemplateEngineOptions, U as UpgradeInfo, a as TemplateContext, L as LocalManifest, b as TemplateSchema, R as Registry, c as TemplateEntry, F as FileSystem } from './types-eFHiz2EO.js';
export { d as TemplateField } from './types-eFHiz2EO.js';

declare class TemplateEngine {
    private options;
    constructor(options: TemplateEngineOptions);
    checkUpdates(): Promise<UpgradeInfo[]>;
    upgrade(templateName: string): Promise<void>;
    render(templateName: string, targetDir: string, context: TemplateContext): Promise<void>;
    listCached(): Promise<LocalManifest>;
    cleanCache(keepVersions?: number): Promise<void>;
    getSchema(templateName: string): Promise<TemplateSchema>;
    private deriveComputedFlags;
    private resolveTemplateDir;
    private readTemplateTree;
    private isDirectory;
    private removeDir;
}

interface FileEntry {
    relativePath: string;
    sourcePath: string;
    content: string | null;
}
declare function replaceVariables(content: string, ctx: TemplateContext): string;
declare function evaluateConditionBlocks(content: string, ctx: TemplateContext, ext: string): string;
declare function filterConditionalFiles(files: FileEntry[], ctx: TemplateContext): FileEntry[];
declare function renderJsonFile(content: string, ctx: TemplateContext, ext: string): string;
declare function isTextFile(filename: string): boolean;

declare function fetchRegistry(url: string, timeout?: number): Promise<Registry | null>;
declare function isCompatible(entry: TemplateEntry, sdkVersion: string): boolean;

declare function readLocalManifest(cacheDir: string, fs: FileSystem): Promise<LocalManifest | null>;
declare function saveLocalManifest(cacheDir: string, manifest: LocalManifest, fs: FileSystem): Promise<void>;

export { FileSystem, LocalManifest, Registry, TemplateContext, TemplateEngine, TemplateEngineOptions, TemplateEntry, TemplateSchema, UpgradeInfo, evaluateConditionBlocks, fetchRegistry, filterConditionalFiles, isCompatible, isTextFile, readLocalManifest, renderJsonFile, replaceVariables, saveLocalManifest };
