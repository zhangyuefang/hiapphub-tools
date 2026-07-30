import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { FileSystem } from './types.js';

export class NodeFileSystem implements FileSystem {
  async readFile(filePath: string): Promise<string> {
    return fs.readFile(filePath, 'utf-8');
  }

  async writeFile(filePath: string, content: string): Promise<void> {
    await fs.writeFile(filePath, content, 'utf-8');
  }

  async mkdir(dirPath: string, opts?: { recursive?: boolean }): Promise<void> {
    await fs.mkdir(dirPath, { recursive: opts?.recursive ?? false });
  }

  async exists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async readDir(dirPath: string): Promise<string[]> {
    return fs.readdir(dirPath);
  }

  async copyFile(src: string, dest: string): Promise<void> {
    const dir = path.dirname(dest);
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(src, dest);
  }

  async stat(filePath: string): Promise<{ isDirectory: boolean; isFile: boolean }> {
    const s = await fs.stat(filePath);
    return { isDirectory: s.isDirectory(), isFile: s.isFile() };
  }

  async unlink(filePath: string): Promise<void> {
    await fs.unlink(filePath);
  }

  async rmdir(dirPath: string): Promise<void> {
    await fs.rmdir(dirPath);
  }
}
