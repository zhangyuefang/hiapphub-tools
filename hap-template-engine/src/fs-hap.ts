import type { FileSystem } from './types.js';

interface HapFsBridge {
  readTextFile(path: string): Promise<string>;
  writeTextFile(path: string, content: string): Promise<void>;
  createDir(path: string, opts?: { recursive?: boolean }): Promise<void>;
  exists(path: string): Promise<boolean>;
  readDir(path: string): Promise<{ name: string; isDir: boolean }[]>;
  metadata(path: string): Promise<{ isDir: boolean; isFile: boolean }>;
  remove(path: string): Promise<void>;
}

function getHapFs(): HapFsBridge {
  const hap = (globalThis as any).hap ?? (globalThis as any).window?.hap;
  if (!hap?.fs) throw new Error('hap.fs is not available in this environment');
  return hap.fs as HapFsBridge;
}

export class HapFileSystem implements FileSystem {
  private get hapFs(): HapFsBridge {
    return getHapFs();
  }

  async readFile(path: string): Promise<string> {
    return this.hapFs.readTextFile(path);
  }

  async writeFile(path: string, content: string): Promise<void> {
    await this.hapFs.writeTextFile(path, content);
  }

  async mkdir(path: string, opts?: { recursive?: boolean }): Promise<void> {
    await this.hapFs.createDir(path, opts);
  }

  async exists(path: string): Promise<boolean> {
    return this.hapFs.exists(path);
  }

  async readDir(path: string): Promise<string[]> {
    const entries = await this.hapFs.readDir(path);
    return entries.map(e => e.name);
  }

  async copyFile(src: string, dest: string): Promise<void> {
    const content = await this.hapFs.readTextFile(src);
    await this.hapFs.writeTextFile(dest, content);
  }

  async stat(path: string): Promise<{ isDirectory: boolean; isFile: boolean }> {
    const meta = await this.hapFs.metadata(path);
    return { isDirectory: meta.isDir, isFile: meta.isFile };
  }

  async unlink(path: string): Promise<void> {
    await this.hapFs.remove(path);
  }
}
