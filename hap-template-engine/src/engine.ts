import * as semver from 'semver';
import type {
  TemplateEngineOptions, TemplateContext, TemplateSchema,
  UpgradeInfo, LocalManifest, FileSystem,
} from './types.js';
import { fetchRegistry, isCompatible } from './registry.js';
import { readLocalManifest, saveLocalManifest } from './cache.js';
import {
  replaceVariables, evaluateConditionBlocks,
  filterConditionalFiles, renderJsonFile, isTextFile,
  type FileEntry,
} from './renderer.js';

export class TemplateEngine {
  constructor(private options: TemplateEngineOptions) {}

  async checkUpdates(): Promise<UpgradeInfo[]> {
    if (this.options.offline) return [];
    const registry = await fetchRegistry(this.options.registryUrl);
    if (!registry) return [];
    const local = await readLocalManifest(this.options.cacheDir, this.options.fs);
    const results: UpgradeInfo[] = [];

    for (const [name, entry] of Object.entries(registry.templates)) {
      const current = local?.templates[name]?.version;
      if (!current || semver.gt(entry.version, current)) {
        results.push({
          template: name,
          current: current || '0.0.0',
          available: entry.version,
          compatible: isCompatible(entry, this.options.sdkVersion),
          breaking_changes: entry.breaking_changes,
        });
      }
    }
    return results;
  }

  async upgrade(templateName: string): Promise<void> {
    const registry = await fetchRegistry(this.options.registryUrl);
    if (!registry) throw new Error('Failed to fetch registry');
    const entry = registry.templates[templateName];
    if (!entry) throw new Error(`Template "${templateName}" not found in registry`);
    if (!isCompatible(entry, this.options.sdkVersion)) {
      throw new Error(`Template "${templateName}" v${entry.version} requires SDK ${entry.min_sdk}-${entry.max_sdk}`);
    }

    const baseUrl = this.options.registryUrl.replace(/\/[^/]+$/, '/');
    const archiveUrl = baseUrl + entry.archive;
    const tempPath = `${this.options.cacheDir}/_tmp_${templateName}.tar.gz`;
    const targetDir = `${this.options.cacheDir}/${templateName}/${entry.version}`;

    await this.options.fs.mkdir(this.options.cacheDir, { recursive: true });

    if (!this.options.downloadFile) {
      throw new Error('downloadFile option is required for upgrade');
    }
    await this.options.downloadFile(archiveUrl, tempPath);

    await this.options.fs.mkdir(targetDir, { recursive: true });
    if (this.options.extractArchive) {
      await this.options.extractArchive(tempPath, targetDir);
    }

    const local = await readLocalManifest(this.options.cacheDir, this.options.fs) || {
      sdk_version: this.options.sdkVersion,
      templates: {},
      last_check: new Date().toISOString(),
    };
    local.templates[templateName] = {
      version: entry.version,
      path: targetDir,
      cached_at: new Date().toISOString(),
    };
    local.last_check = new Date().toISOString();
    await saveLocalManifest(this.options.cacheDir, local, this.options.fs);
  }

  async render(templateName: string, targetDir: string, context: TemplateContext): Promise<void> {
    const templateDir = await this.resolveTemplateDir(templateName);
    if (!templateDir) throw new Error(`Template "${templateName}" not found`);

    const ctx = this.deriveComputedFlags(context);
    const files = await this.readTemplateTree(templateDir);
    const filtered = filterConditionalFiles(files, ctx);

    await this.options.fs.mkdir(targetDir, { recursive: true });

    for (const file of filtered) {
      const destPath = `${targetDir}/${file.relativePath}`;
      const destDir = destPath.substring(0, destPath.lastIndexOf('/'));
      if (destDir !== targetDir) {
        await this.options.fs.mkdir(destDir, { recursive: true });
      }

      if (file.content === null) {
        if (this.options.fs.copyFile) {
          await this.options.fs.copyFile(`${templateDir}/${file.sourcePath}`, destPath);
        }
        continue;
      }

      const ext = file.relativePath.split('.').pop() || '';
      let output: string;
      if (ext === 'json' || ext === 'jsonc') {
        output = renderJsonFile(file.content, ctx, ext);
      } else {
        output = replaceVariables(evaluateConditionBlocks(file.content, ctx, ext), ctx);
      }
      await this.options.fs.writeFile(destPath, output);
    }
  }

  async listCached(): Promise<LocalManifest> {
    const manifest = await readLocalManifest(this.options.cacheDir, this.options.fs);
    return manifest || { sdk_version: this.options.sdkVersion, templates: {}, last_check: '' };
  }

  async cleanCache(keepVersions = 3): Promise<void> {
    const fs = this.options.fs;
    if (!await fs.exists(this.options.cacheDir)) return;
    const templates = await fs.readDir(this.options.cacheDir);

    for (const tpl of templates) {
      if (tpl === 'manifest.json' || tpl.startsWith('_tmp')) continue;
      const tplDir = `${this.options.cacheDir}/${tpl}`;
      const isDir = await this.isDirectory(tplDir, tpl);
      if (!isDir) continue;

      try {
        const versions = (await fs.readDir(tplDir)).filter(v => semver.valid(v));
        if (versions.length <= keepVersions) continue;

        const sorted = versions.sort((a, b) => semver.compare(a, b));
        const toRemove = sorted.slice(0, sorted.length - keepVersions);
        for (const ver of toRemove) {
          await this.removeDir(`${tplDir}/${ver}`);
        }
      } catch {
        continue;
      }
    }
  }

  async getSchema(templateName: string): Promise<TemplateSchema> {
    const templateDir = await this.resolveTemplateDir(templateName);
    if (!templateDir) throw new Error(`Template "${templateName}" not found`);
    const schemaPath = `${templateDir}/template.schema.json`;
    if (!await this.options.fs.exists(schemaPath)) {
      return { fields: [] };
    }
    const raw = await this.options.fs.readFile(schemaPath);
    return JSON.parse(raw) as TemplateSchema;
  }

  private deriveComputedFlags(ctx: TemplateContext): TemplateContext {
    const derived = { ...ctx };
    if (derived.framework) {
      derived[derived.framework as string] = true;
    }
    return derived;
  }

  private async resolveTemplateDir(name: string): Promise<string | null> {
    const cachedPath = `${this.options.cacheDir}/${name}`;
    if (await this.options.fs.exists(cachedPath)) {
      const versions = await this.options.fs.readDir(cachedPath);
      const validVersions = versions.filter(v => semver.valid(v));
      if (validVersions.length > 0) {
        const latest = validVersions.sort((a, b) => semver.compare(a, b)).pop()!;
        return `${cachedPath}/${latest}`;
      }
    }
    if (this.options.fallbackTemplateDir) {
      const fallback = `${this.options.fallbackTemplateDir}/${name}`;
      if (await this.options.fs.exists(fallback)) return fallback;
    }
    return null;
  }

  private async readTemplateTree(dir: string, base = ''): Promise<FileEntry[]> {
    const entries: FileEntry[] = [];
    const items = await this.options.fs.readDir(dir);
    for (const item of items) {
      if (item === 'template.schema.json') continue;
      const fullPath = `${dir}/${item}`;
      const relativePath = base ? `${base}/${item}` : item;
      const isDir = await this.isDirectory(fullPath, item);
      if (isDir) {
        entries.push(...await this.readTemplateTree(fullPath, relativePath));
      } else {
        entries.push({
          relativePath,
          sourcePath: relativePath,
          content: isTextFile(item) ? await this.options.fs.readFile(fullPath) : null,
        });
      }
    }
    return entries;
  }

  private async isDirectory(path: string, name: string): Promise<boolean> {
    if (this.options.fs.stat) {
      const s = await this.options.fs.stat(path);
      return s.isDirectory;
    }
    if (name.includes('.')) return false;
    try { await this.options.fs.readDir(path); return true; } catch { return false; }
  }

  private async removeDir(dirPath: string): Promise<void> {
    const fs = this.options.fs;
    if (!fs.unlink || !fs.rmdir) return;
    const items = await fs.readDir(dirPath);
    for (const item of items) {
      const full = `${dirPath}/${item}`;
      const isDir = await this.isDirectory(full, item);
      if (isDir) {
        await this.removeDir(full);
      } else {
        await fs.unlink(full);
      }
    }
    await fs.rmdir(dirPath);
  }
}
