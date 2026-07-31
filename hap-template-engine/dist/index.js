// src/engine.ts
import * as semver2 from "semver";

// src/registry.ts
import * as semver from "semver";
async function fetchRegistry(url, timeout = 5e3) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
function isCompatible(entry, sdkVersion) {
  if (!semver.valid(sdkVersion)) return false;
  const minOk = semver.gte(sdkVersion, entry.min_sdk);
  const maxOk = entry.max_sdk === "*" || semver.lte(sdkVersion, entry.max_sdk);
  return minOk && maxOk;
}

// src/cache.ts
var MANIFEST_FILE = "manifest.json";
async function readLocalManifest(cacheDir, fs) {
  const path = `${cacheDir}/${MANIFEST_FILE}`;
  try {
    if (!await fs.exists(path)) return null;
    const raw = await fs.readFile(path);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
async function saveLocalManifest(cacheDir, manifest, fs) {
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(`${cacheDir}/${MANIFEST_FILE}`, JSON.stringify(manifest, null, 2));
}

// src/renderer.ts
import { parse } from "jsonc-parser";
var FILTERS = {
  kebab: (s) => s.replace(/([a-z])([A-Z])/g, "$1-$2").replace(/_/g, "-").toLowerCase(),
  snake: (s) => s.replace(/([a-z])([A-Z])/g, "$1_$2").replace(/-/g, "_").toLowerCase(),
  pascal: (s) => s.split(/[-_]/).filter((w) => w).map((w) => w[0].toUpperCase() + w.slice(1)).join(""),
  upper: (s) => s.replace(/([a-z])([A-Z])/g, "$1_$2").replace(/-/g, "_").toUpperCase()
};
var VAR_REGEX = /\{\{([^}|]+?)(?:\s*\|\s*(\w+))?\}\}/g;
function replaceVariables(content, ctx) {
  return content.replace(VAR_REGEX, (_, key, filter) => {
    const value = String(ctx[key.trim()] ?? "");
    if (filter && FILTERS[filter]) return FILTERS[filter](value);
    return value;
  });
}
var COMMENT_PREFIXES = {
  ts: "//",
  tsx: "//",
  js: "//",
  jsx: "//",
  rs: "//",
  css: "/*",
  scss: "/*",
  html: "<!--",
  yaml: "#",
  toml: "#",
  json: "//",
  jsonc: "//"
};
var COMMENT_SUFFIXES = {
  css: "*/",
  scss: "*/",
  html: "-->"
};
function escapeForRegex(s) {
  return s.replace(/([/*\\^$.|?+()[\]{}])/g, "\\$1");
}
function buildMarkerRegex(ext) {
  const pre = COMMENT_PREFIXES[ext] || "//";
  const suf = COMMENT_SUFFIXES[ext] || "";
  const prePat = escapeForRegex(pre);
  const sufPat = suf ? `\\s*${escapeForRegex(suf)}` : "";
  return {
    ifRegex: new RegExp(`^\\s*${prePat}\\s*\\{\\{#if\\s+(\\w+)\\}\\}${sufPat}\\s*$`),
    endRegex: new RegExp(`^\\s*${prePat}\\s*\\{\\{\\/if\\}\\}${sufPat}\\s*$`)
  };
}
function evaluateConditionBlocks(content, ctx, ext) {
  const { ifRegex, endRegex } = buildMarkerRegex(ext);
  const lines = content.split("\n");
  const result = [];
  const stack = [];
  for (const line of lines) {
    const ifMatch = line.match(ifRegex);
    if (ifMatch) {
      const parentActive = stack.length === 0 || stack[stack.length - 1];
      stack.push(parentActive && !!ctx[ifMatch[1]]);
      continue;
    }
    if (endRegex.test(line)) {
      stack.pop();
      continue;
    }
    const active = stack.length === 0 || stack[stack.length - 1];
    if (active) result.push(line);
  }
  return result.join("\n");
}
var RENAME_MAP = {
  "_gitignore": ".gitignore",
  "_npmignore": ".npmignore",
  "_env": ".env"
};
function renameSpecialFiles(path) {
  return path.replace(/(?:^|\/)(_(?:gitignore|npmignore|env))$/g, (_, file) => {
    const base = path.slice(0, path.length - file.length);
    return base + (RENAME_MAP[file] || file);
  });
}
function filterConditionalFiles(files, ctx) {
  return files.filter((f) => {
    const matches = [...f.relativePath.matchAll(/\[(!?\w+)\]/g)];
    if (matches.length === 0) return true;
    return matches.every(([, cond]) => {
      const negate = cond.startsWith("!");
      const key = negate ? cond.slice(1) : cond;
      return negate ? !ctx[key] : !!ctx[key];
    });
  }).map((f) => {
    let path = f.relativePath.replace(/\[!?\w+\]/g, "");
    path = renameSpecialFiles(path);
    return { ...f, relativePath: path, sourcePath: f.sourcePath };
  });
}
function renderJsonFile(content, ctx, ext) {
  let processed = evaluateConditionBlocks(content, ctx, ext);
  processed = replaceVariables(processed, ctx);
  const obj = parse(processed);
  if (obj === void 0) return processed;
  return JSON.stringify(obj, null, 2) + "\n";
}
var TEXT_EXTENSIONS = /* @__PURE__ */ new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "json",
  "jsonc",
  "html",
  "css",
  "scss",
  "yaml",
  "yml",
  "toml",
  "md",
  "txt",
  "rs",
  "lock",
  "gitignore",
  "eslintrc",
  "prettierrc",
  "editorconfig"
]);
var BINARY_DOTFILES = /* @__PURE__ */ new Set([".DS_Store", ".ico"]);
function isTextFile(filename) {
  const basename = filename.split("/").pop() || filename;
  if (BINARY_DOTFILES.has(basename)) return false;
  if (basename.startsWith(".")) return true;
  const ext = basename.split(".").pop()?.toLowerCase() || "";
  if (TEXT_EXTENSIONS.has(ext)) return true;
  return false;
}

// src/engine.ts
var TemplateEngine = class {
  constructor(options) {
    this.options = options;
  }
  options;
  async checkUpdates() {
    if (this.options.offline) return [];
    const registry = await fetchRegistry(this.options.registryUrl);
    if (!registry) return [];
    const local = await readLocalManifest(this.options.cacheDir, this.options.fs);
    const results = [];
    for (const [name, entry] of Object.entries(registry.templates)) {
      const current = local?.templates[name]?.version;
      if (!current || semver2.gt(entry.version, current)) {
        results.push({
          template: name,
          current: current || "0.0.0",
          available: entry.version,
          compatible: isCompatible(entry, this.options.sdkVersion),
          breaking_changes: entry.breaking_changes
        });
      }
    }
    return results;
  }
  async upgrade(templateName) {
    const registry = await fetchRegistry(this.options.registryUrl);
    if (!registry) throw new Error("Failed to fetch registry");
    const entry = registry.templates[templateName];
    if (!entry) throw new Error(`Template "${templateName}" not found in registry`);
    if (!isCompatible(entry, this.options.sdkVersion)) {
      throw new Error(`Template "${templateName}" v${entry.version} requires SDK ${entry.min_sdk}-${entry.max_sdk}`);
    }
    const baseUrl = this.options.registryUrl.replace(/\/[^/]+$/, "/");
    const archiveUrl = baseUrl + entry.archive;
    const tempPath = `${this.options.cacheDir}/_tmp_${templateName}.tar.gz`;
    const targetDir = `${this.options.cacheDir}/${templateName}/${entry.version}`;
    await this.options.fs.mkdir(this.options.cacheDir, { recursive: true });
    if (!this.options.downloadFile) {
      throw new Error("downloadFile option is required for upgrade");
    }
    await this.options.downloadFile(archiveUrl, tempPath);
    await this.options.fs.mkdir(targetDir, { recursive: true });
    if (this.options.extractArchive) {
      await this.options.extractArchive(tempPath, targetDir);
    }
    const local = await readLocalManifest(this.options.cacheDir, this.options.fs) || {
      sdk_version: this.options.sdkVersion,
      templates: {},
      last_check: (/* @__PURE__ */ new Date()).toISOString()
    };
    local.templates[templateName] = {
      version: entry.version,
      path: targetDir,
      cached_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    local.last_check = (/* @__PURE__ */ new Date()).toISOString();
    await saveLocalManifest(this.options.cacheDir, local, this.options.fs);
  }
  async render(templateName, targetDir, context) {
    const templateDir = await this.resolveTemplateDir(templateName);
    if (!templateDir) throw new Error(`Template "${templateName}" not found`);
    const ctx = this.deriveComputedFlags(context);
    const files = await this.readTemplateTree(templateDir);
    const filtered = filterConditionalFiles(files, ctx);
    await this.options.fs.mkdir(targetDir, { recursive: true });
    for (const file of filtered) {
      const destPath = `${targetDir}/${file.relativePath}`;
      const destDir = destPath.substring(0, destPath.lastIndexOf("/"));
      if (destDir !== targetDir) {
        await this.options.fs.mkdir(destDir, { recursive: true });
      }
      if (file.content === null) {
        if (this.options.fs.copyFile) {
          await this.options.fs.copyFile(`${templateDir}/${file.sourcePath}`, destPath);
        }
        continue;
      }
      const ext = file.relativePath.split(".").pop() || "";
      let output;
      if (ext === "json" || ext === "jsonc") {
        output = renderJsonFile(file.content, ctx, ext);
      } else {
        output = replaceVariables(evaluateConditionBlocks(file.content, ctx, ext), ctx);
      }
      await this.options.fs.writeFile(destPath, output);
    }
  }
  async listCached() {
    const manifest = await readLocalManifest(this.options.cacheDir, this.options.fs);
    return manifest || { sdk_version: this.options.sdkVersion, templates: {}, last_check: "" };
  }
  async cleanCache(keepVersions = 3) {
    const fs = this.options.fs;
    if (!await fs.exists(this.options.cacheDir)) return;
    const templates = await fs.readDir(this.options.cacheDir);
    for (const tpl of templates) {
      if (tpl === "manifest.json" || tpl.startsWith("_tmp")) continue;
      const tplDir = `${this.options.cacheDir}/${tpl}`;
      const isDir = await this.isDirectory(tplDir, tpl);
      if (!isDir) continue;
      try {
        const versions = (await fs.readDir(tplDir)).filter((v) => semver2.valid(v));
        if (versions.length <= keepVersions) continue;
        const sorted = versions.sort((a, b) => semver2.compare(a, b));
        const toRemove = sorted.slice(0, sorted.length - keepVersions);
        for (const ver of toRemove) {
          await this.removeDir(`${tplDir}/${ver}`);
        }
      } catch {
        continue;
      }
    }
  }
  async getSchema(templateName) {
    const templateDir = await this.resolveTemplateDir(templateName);
    if (!templateDir) throw new Error(`Template "${templateName}" not found`);
    const schemaPath = `${templateDir}/template.schema.json`;
    if (!await this.options.fs.exists(schemaPath)) {
      return { fields: [] };
    }
    const raw = await this.options.fs.readFile(schemaPath);
    return JSON.parse(raw);
  }
  deriveComputedFlags(ctx) {
    const derived = { ...ctx };
    if (derived.framework) {
      derived[derived.framework] = true;
    }
    return derived;
  }
  async resolveTemplateDir(name) {
    const cachedPath = `${this.options.cacheDir}/${name}`;
    if (await this.options.fs.exists(cachedPath)) {
      const versions = await this.options.fs.readDir(cachedPath);
      const validVersions = versions.filter((v) => semver2.valid(v));
      if (validVersions.length > 0) {
        const latest = validVersions.sort((a, b) => semver2.compare(a, b)).pop();
        return `${cachedPath}/${latest}`;
      }
    }
    if (this.options.fallbackTemplateDir) {
      const fallback = `${this.options.fallbackTemplateDir}/${name}`;
      if (await this.options.fs.exists(fallback)) return fallback;
    }
    return null;
  }
  async readTemplateTree(dir, base = "") {
    const entries = [];
    const items = await this.options.fs.readDir(dir);
    for (const item of items) {
      if (item === "template.schema.json") continue;
      const fullPath = `${dir}/${item}`;
      const relativePath = base ? `${base}/${item}` : item;
      const isDir = await this.isDirectory(fullPath, item);
      if (isDir) {
        entries.push(...await this.readTemplateTree(fullPath, relativePath));
      } else {
        entries.push({
          relativePath,
          sourcePath: relativePath,
          content: isTextFile(item) ? await this.options.fs.readFile(fullPath) : null
        });
      }
    }
    return entries;
  }
  async isDirectory(path, name) {
    if (this.options.fs.stat) {
      const s = await this.options.fs.stat(path);
      return s.isDirectory;
    }
    if (name.includes(".")) return false;
    try {
      await this.options.fs.readDir(path);
      return true;
    } catch {
      return false;
    }
  }
  async removeDir(dirPath) {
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
};
export {
  TemplateEngine,
  evaluateConditionBlocks,
  fetchRegistry,
  filterConditionalFiles,
  isCompatible,
  isTextFile,
  readLocalManifest,
  renderJsonFile,
  replaceVariables,
  saveLocalManifest
};
