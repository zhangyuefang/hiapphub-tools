import { parse } from 'jsonc-parser';
import type { TemplateContext } from './types.js';

export interface FileEntry {
  relativePath: string;
  sourcePath: string;
  content: string | null;
}

const FILTERS: Record<string, (s: string) => string> = {
  kebab: (s) => s
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/_/g, '-')
    .toLowerCase(),
  snake: (s) => s
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/-/g, '_')
    .toLowerCase(),
  pascal: (s) => s.split(/[-_]/).filter(w => w).map(w => w[0].toUpperCase() + w.slice(1)).join(''),
  upper: (s) => s.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/-/g, '_').toUpperCase(),
};

const VAR_REGEX = /\{\{([^}|]+?)(?:\s*\|\s*(\w+))?\}\}/g;

export function replaceVariables(content: string, ctx: TemplateContext): string {
  return content.replace(VAR_REGEX, (_, key: string, filter: string) => {
    const value = String(ctx[key.trim()] ?? '');
    if (filter && FILTERS[filter]) return FILTERS[filter](value);
    return value;
  });
}

const COMMENT_PREFIXES: Record<string, string> = {
  ts: '//', tsx: '//', js: '//', jsx: '//', rs: '//',
  css: '/*', scss: '/*',
  html: '<!--', yaml: '#', toml: '#',
  json: '//', jsonc: '//',
};

const COMMENT_SUFFIXES: Record<string, string> = {
  css: '*/', scss: '*/',
  html: '-->',
};

function escapeForRegex(s: string): string {
  return s.replace(/([/*\\^$.|?+()[\]{}])/g, '\\$1');
}

function buildMarkerRegex(ext: string): { ifRegex: RegExp; endRegex: RegExp } {
  const pre = COMMENT_PREFIXES[ext] || '//';
  const suf = COMMENT_SUFFIXES[ext] || '';
  const prePat = escapeForRegex(pre);
  const sufPat = suf ? `\\s*${escapeForRegex(suf)}` : '';
  return {
    ifRegex: new RegExp(`^\\s*${prePat}\\s*\\{\\{#if\\s+(\\w+)\\}\\}${sufPat}\\s*$`),
    endRegex: new RegExp(`^\\s*${prePat}\\s*\\{\\{\\/if\\}\\}${sufPat}\\s*$`),
  };
}

export function evaluateConditionBlocks(content: string, ctx: TemplateContext, ext: string): string {
  const { ifRegex, endRegex } = buildMarkerRegex(ext);
  const lines = content.split('\n');
  const result: string[] = [];
  const stack: boolean[] = [];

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

  return result.join('\n');
}

const RENAME_MAP: Record<string, string> = {
  '_gitignore': '.gitignore',
  '_npmignore': '.npmignore',
  '_env': '.env',
};

function renameSpecialFiles(path: string): string {
  return path.replace(/(?:^|\/)(_(?:gitignore|npmignore|env))$/g, (_, file) => {
    const base = path.slice(0, path.length - file.length);
    return base + (RENAME_MAP[file] || file);
  });
}

export function filterConditionalFiles(files: FileEntry[], ctx: TemplateContext): FileEntry[] {
  return files
    .filter(f => {
      const matches = [...f.relativePath.matchAll(/\[(!?\w+)\]/g)];
      if (matches.length === 0) return true;
      return matches.every(([, cond]) => {
        const negate = cond.startsWith('!');
        const key = negate ? cond.slice(1) : cond;
        return negate ? !ctx[key] : !!ctx[key];
      });
    })
    .map(f => {
      let path = f.relativePath.replace(/\[!?\w+\]/g, '');
      path = renameSpecialFiles(path);
      return { ...f, relativePath: path, sourcePath: f.sourcePath };
    });
}

export function renderJsonFile(content: string, ctx: TemplateContext, ext: string): string {
  let processed = evaluateConditionBlocks(content, ctx, ext);
  processed = replaceVariables(processed, ctx);
  const obj = parse(processed);
  if (obj === undefined) return processed;
  return JSON.stringify(obj, null, 2) + '\n';
}

const TEXT_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'json', 'jsonc', 'html', 'css', 'scss',
  'yaml', 'yml', 'toml', 'md', 'txt', 'rs', 'lock',
  'gitignore', 'eslintrc', 'prettierrc', 'editorconfig',
]);

const BINARY_DOTFILES = new Set(['.DS_Store', '.ico']);

export function isTextFile(filename: string): boolean {
  const basename = filename.split('/').pop() || filename;
  if (BINARY_DOTFILES.has(basename)) return false;
  if (basename.startsWith('.')) return true;
  const ext = basename.split('.').pop()?.toLowerCase() || '';
  if (TEXT_EXTENSIONS.has(ext)) return true;
  return false;
}
