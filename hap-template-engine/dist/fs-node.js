// src/fs-node.ts
import * as fs from "fs/promises";
import * as path from "path";
var NodeFileSystem = class {
  async readFile(filePath) {
    return fs.readFile(filePath, "utf-8");
  }
  async writeFile(filePath, content) {
    await fs.writeFile(filePath, content, "utf-8");
  }
  async mkdir(dirPath, opts) {
    await fs.mkdir(dirPath, { recursive: opts?.recursive ?? false });
  }
  async exists(filePath) {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }
  async readDir(dirPath) {
    return fs.readdir(dirPath);
  }
  async copyFile(src, dest) {
    const dir = path.dirname(dest);
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(src, dest);
  }
  async stat(filePath) {
    const s = await fs.stat(filePath);
    return { isDirectory: s.isDirectory(), isFile: s.isFile() };
  }
  async unlink(filePath) {
    await fs.unlink(filePath);
  }
  async rmdir(dirPath) {
    await fs.rmdir(dirPath);
  }
};
export {
  NodeFileSystem
};
