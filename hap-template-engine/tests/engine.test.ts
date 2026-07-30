import { describe, it, expect, beforeEach } from 'vitest';
import { TemplateEngine } from '../src/engine.js';
import type { FileSystem, TemplateContext } from '../src/types.js';

class MemoryFS implements FileSystem {
  files = new Map<string, string>();
  dirs = new Set<string>();

  async readFile(path: string): Promise<string> {
    const content = this.files.get(path);
    if (content === undefined) throw new Error(`ENOENT: ${path}`);
    return content;
  }

  async writeFile(path: string, content: string): Promise<void> {
    this.files.set(path, content);
  }

  async mkdir(path: string): Promise<void> {
    this.dirs.add(path);
  }

  async exists(path: string): Promise<boolean> {
    return this.files.has(path) || this.dirs.has(path);
  }

  async readDir(path: string): Promise<string[]> {
    const prefix = path.endsWith('/') ? path : path + '/';
    const entries = new Set<string>();
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) {
        const rest = key.slice(prefix.length);
        const seg = rest.split('/')[0];
        if (seg) entries.add(seg);
      }
    }
    for (const dir of this.dirs) {
      if (dir.startsWith(prefix) && dir !== path) {
        const rest = dir.slice(prefix.length);
        const seg = rest.split('/')[0];
        if (seg) entries.add(seg);
      }
    }
    return [...entries];
  }

  async stat(path: string): Promise<{ isDirectory: boolean; isFile: boolean }> {
    if (this.dirs.has(path)) return { isDirectory: true, isFile: false };
    if (this.files.has(path)) return { isDirectory: false, isFile: true };
    const prefix = path.endsWith('/') ? path : path + '/';
    for (const key of this.files.keys()) {
      if (key.startsWith(prefix)) return { isDirectory: true, isFile: false };
    }
    for (const dir of this.dirs) {
      if (dir.startsWith(prefix)) return { isDirectory: true, isFile: false };
    }
    throw new Error(`ENOENT: ${path}`);
  }

  async copyFile(src: string, dest: string): Promise<void> {
    const content = this.files.get(src);
    if (content === undefined) throw new Error(`ENOENT: ${src}`);
    this.files.set(dest, content);
  }

  async unlink(path: string): Promise<void> {
    this.files.delete(path);
  }

  async rmdir(path: string): Promise<void> {
    this.dirs.delete(path);
  }
}

describe('TemplateEngine.render', () => {
  let memfs: MemoryFS;
  let engine: TemplateEngine;

  beforeEach(() => {
    memfs = new MemoryFS();
    memfs.dirs.add('/templates/test-app');
    memfs.dirs.add('/templates/test-app/src');
    memfs.files.set('/templates/test-app/package.json', '{\n  "name": "{{name}}"\n}\n');
    memfs.files.set('/templates/test-app/src/main.ts', 'console.log("{{name}}");\n');
    memfs.files.set('/templates/test-app/template.schema.json', '{"fields":[]}');

    engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/registry.json',
      sdkVersion: '0.1.0',
      fallbackTemplateDir: '/templates',
      offline: true,
    });
  });

  it('renders basic template with variable replacement', async () => {
    const ctx: TemplateContext = { name: 'my-app', id: 'my-app', type: 'hap', uuid: 'uuid-1' };
    await engine.render('test-app', '/output', ctx);

    const pkg = memfs.files.get('/output/package.json')!;
    expect(JSON.parse(pkg).name).toBe('my-app');
    const main = memfs.files.get('/output/src/main.ts')!;
    expect(main).toBe('console.log("my-app");\n');
  });

  it('skips template.schema.json in output', async () => {
    const ctx: TemplateContext = { name: 'x', id: 'x', type: 'hap', uuid: 'u' };
    await engine.render('test-app', '/out2', ctx);
    expect(memfs.files.has('/out2/template.schema.json')).toBe(false);
  });

  it('handles conditional files', async () => {
    memfs.files.set('/templates/test-app/[react]App.tsx', 'react app');
    memfs.files.set('/templates/test-app/[vanilla]App.ts', 'vanilla app');

    const ctx: TemplateContext = { name: 'a', id: 'a', type: 'hap', uuid: 'u', framework: 'react' };
    await engine.render('test-app', '/out3', ctx);

    expect(memfs.files.has('/out3/App.tsx')).toBe(true);
    expect(memfs.files.get('/out3/App.tsx')).toBe('react app');
    expect(memfs.files.has('/out3/App.ts')).toBe(false);
  });

  it('handles conditional content blocks', async () => {
    memfs.files.set('/templates/test-app/config.ts', [
      'export const config = {',
      '  base: true,',
      '  // {{#if react}}',
      '  framework: "react",',
      '  // {{/if}}',
      '};',
    ].join('\n'));

    const ctx: TemplateContext = { name: 'a', id: 'a', type: 'hap', uuid: 'u', framework: 'react' };
    await engine.render('test-app', '/out4', ctx);

    const output = memfs.files.get('/out4/config.ts')!;
    expect(output).toContain('framework: "react"');
  });

  it('throws when template not found', async () => {
    const ctx: TemplateContext = { name: 'a', id: 'a', type: 'hap', uuid: 'u' };
    await expect(engine.render('nonexistent', '/out5', ctx)).rejects.toThrow('not found');
  });

  it('derives computed flags from framework', async () => {
    memfs.files.set('/templates/test-app/[react]r.ts', 'react');
    memfs.files.set('/templates/test-app/[vanilla]v.ts', 'vanilla');

    const ctx: TemplateContext = { name: 'a', id: 'a', type: 'hap', uuid: 'u', framework: 'vanilla' };
    await engine.render('test-app', '/out6', ctx);

    expect(memfs.files.has('/out6/v.ts')).toBe(true);
    expect(memfs.files.has('/out6/r.ts')).toBe(false);
  });
});

describe('TemplateEngine.getSchema', () => {
  it('returns schema from template directory', async () => {
    const memfs = new MemoryFS();
    memfs.dirs.add('/templates/my-tpl');
    memfs.files.set('/templates/my-tpl/template.schema.json', JSON.stringify({
      fields: [{ key: 'name', label: 'Name', type: 'text', required: true }],
    }));

    const engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/r.json',
      sdkVersion: '0.1.0',
      fallbackTemplateDir: '/templates',
      offline: true,
    });

    const schema = await engine.getSchema('my-tpl');
    expect(schema.fields).toHaveLength(1);
    expect(schema.fields[0].key).toBe('name');
  });

  it('returns empty schema when file missing', async () => {
    const memfs = new MemoryFS();
    memfs.dirs.add('/templates/bare');
    memfs.files.set('/templates/bare/index.ts', 'export {}');

    const engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/r.json',
      sdkVersion: '0.1.0',
      fallbackTemplateDir: '/templates',
      offline: true,
    });

    const schema = await engine.getSchema('bare');
    expect(schema.fields).toHaveLength(0);
  });
});

describe('TemplateEngine.checkUpdates', () => {
  it('returns empty when offline', async () => {
    const memfs = new MemoryFS();
    const engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/r.json',
      sdkVersion: '0.1.0',
      offline: true,
    });
    const updates = await engine.checkUpdates();
    expect(updates).toEqual([]);
  });
});

describe('TemplateEngine.cleanCache', () => {
  it('removes old versions keeping specified count', async () => {
    const memfs = new MemoryFS();
    memfs.dirs.add('/cache');
    memfs.dirs.add('/cache/my-tpl');
    memfs.dirs.add('/cache/my-tpl/1.0.0');
    memfs.dirs.add('/cache/my-tpl/1.1.0');
    memfs.dirs.add('/cache/my-tpl/1.2.0');
    memfs.dirs.add('/cache/my-tpl/1.3.0');
    memfs.files.set('/cache/my-tpl/1.0.0/index.ts', 'v1.0');
    memfs.files.set('/cache/my-tpl/1.1.0/index.ts', 'v1.1');
    memfs.files.set('/cache/my-tpl/1.2.0/index.ts', 'v1.2');
    memfs.files.set('/cache/my-tpl/1.3.0/index.ts', 'v1.3');

    const engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/r.json',
      sdkVersion: '0.1.0',
      offline: true,
    });

    await engine.cleanCache(2);
    expect(memfs.dirs.has('/cache/my-tpl/1.0.0')).toBe(false);
    expect(memfs.dirs.has('/cache/my-tpl/1.1.0')).toBe(false);
    expect(memfs.dirs.has('/cache/my-tpl/1.2.0')).toBe(true);
    expect(memfs.dirs.has('/cache/my-tpl/1.3.0')).toBe(true);
  });
});

describe('TemplateEngine.render - edge cases', () => {
  let memfs: MemoryFS;
  let engine: TemplateEngine;

  beforeEach(() => {
    memfs = new MemoryFS();
    engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/registry.json',
      sdkVersion: '0.1.0',
      fallbackTemplateDir: '/templates',
      offline: true,
    });
  });

  it('handles nested conditional directories', async () => {
    memfs.dirs.add('/templates/app');
    memfs.dirs.add('/templates/app/[react]components');
    memfs.files.set('/templates/app/[react]components/Button.tsx', 'export const Button = () => <button>{{name}}</button>;');
    memfs.files.set('/templates/app/[react]components/Input.tsx', 'export const Input = () => <input />;');

    const ctx: TemplateContext = { name: 'my-app', id: 'my-app', type: 'hap', uuid: 'u', framework: 'react' };
    await engine.render('app', '/out', ctx);

    expect(memfs.files.has('/out/components/Button.tsx')).toBe(true);
    expect(memfs.files.get('/out/components/Button.tsx')).toContain('my-app');
    expect(memfs.files.has('/out/components/Input.tsx')).toBe(true);
  });

  it('excludes nested conditional directory when flag is false', async () => {
    memfs.dirs.add('/templates/app');
    memfs.dirs.add('/templates/app/[react]components');
    memfs.files.set('/templates/app/[react]components/Button.tsx', 'react');
    memfs.files.set('/templates/app/index.ts', 'export {}');

    const ctx: TemplateContext = { name: 'x', id: 'x', type: 'hap', uuid: 'u', framework: 'vanilla' };
    await engine.render('app', '/out', ctx);

    expect(memfs.files.has('/out/components/Button.tsx')).toBe(false);
    expect(memfs.files.has('/out/index.ts')).toBe(true);
  });

  it('handles filenames with spaces', async () => {
    memfs.dirs.add('/templates/app');
    memfs.files.set('/templates/app/my file.txt', 'content of {{name}}');

    const ctx: TemplateContext = { name: 'hello', id: 'hello', type: 'hap', uuid: 'u' };
    await engine.render('app', '/out', ctx);

    expect(memfs.files.get('/out/my file.txt')).toBe('content of hello');
  });

  it('handles deeply nested paths', async () => {
    memfs.dirs.add('/templates/app');
    memfs.dirs.add('/templates/app/src');
    memfs.dirs.add('/templates/app/src/lib');
    memfs.dirs.add('/templates/app/src/lib/utils');
    memfs.files.set('/templates/app/src/lib/utils/helper.ts', '// {{name}}');

    const ctx: TemplateContext = { name: 'deep', id: 'deep', type: 'hap', uuid: 'u' };
    await engine.render('app', '/out', ctx);

    expect(memfs.files.get('/out/src/lib/utils/helper.ts')).toBe('// deep');
  });

  it('handles empty template directory', async () => {
    memfs.dirs.add('/templates/empty');

    const ctx: TemplateContext = { name: 'x', id: 'x', type: 'hap', uuid: 'u' };
    await engine.render('empty', '/out', ctx);

    expect(memfs.dirs.has('/out')).toBe(true);
  });

  it('renders malformed JSON as raw text fallback', async () => {
    memfs.dirs.add('/templates/app');
    memfs.files.set('/templates/app/broken.json', '<<<not json at all>>>');

    const ctx: TemplateContext = { name: 'x', id: 'x', type: 'hap', uuid: 'u' };
    await engine.render('app', '/out', ctx);

    expect(memfs.files.get('/out/broken.json')).toBe('<<<not json at all>>>');
  });
});

describe('TemplateEngine.upgrade', () => {
  it('throws when downloadFile not provided', async () => {
    const memfs = new MemoryFS();
    const engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/registry.json',
      sdkVersion: '0.1.0',
    });
    await expect(engine.upgrade('test')).rejects.toThrow('Failed to fetch registry');
  });

  it('throws when offline and no cache for template', async () => {
    const memfs = new MemoryFS();
    const engine = new TemplateEngine({
      fs: memfs,
      cacheDir: '/cache',
      registryUrl: 'https://example.com/registry.json',
      sdkVersion: '0.1.0',
      offline: true,
    });
    await expect(engine.render('missing', '/out', { name: 'x', id: 'x', type: 'hap', uuid: 'u' }))
      .rejects.toThrow('not found');
  });
});
