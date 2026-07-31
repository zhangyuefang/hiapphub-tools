// src/fs-hap.ts
function getHapFs() {
  const hap = globalThis.hap ?? globalThis.window?.hap;
  if (!hap?.fs) throw new Error("hap.fs is not available in this environment");
  return hap.fs;
}
var HapFileSystem = class {
  get hapFs() {
    return getHapFs();
  }
  async readFile(path) {
    return this.hapFs.readTextFile(path);
  }
  async writeFile(path, content) {
    await this.hapFs.writeTextFile(path, content);
  }
  async mkdir(path, opts) {
    await this.hapFs.createDir(path, opts);
  }
  async exists(path) {
    return this.hapFs.exists(path);
  }
  async readDir(path) {
    const entries = await this.hapFs.readDir(path);
    return entries.map((e) => e.name);
  }
  async copyFile(src, dest) {
    const content = await this.hapFs.readTextFile(src);
    await this.hapFs.writeTextFile(dest, content);
  }
  async stat(path) {
    const meta = await this.hapFs.metadata(path);
    return { isDirectory: meta.isDir, isFile: meta.isFile };
  }
  async unlink(path) {
    await this.hapFs.remove(path);
  }
};
export {
  HapFileSystem
};
