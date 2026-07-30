import type { FileSystem, LocalManifest } from './types.js';

const MANIFEST_FILE = 'manifest.json';

export async function readLocalManifest(cacheDir: string, fs: FileSystem): Promise<LocalManifest | null> {
  const path = `${cacheDir}/${MANIFEST_FILE}`;
  try {
    if (!await fs.exists(path)) return null;
    const raw = await fs.readFile(path);
    return JSON.parse(raw) as LocalManifest;
  } catch {
    return null;
  }
}

export async function saveLocalManifest(cacheDir: string, manifest: LocalManifest, fs: FileSystem): Promise<void> {
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(`${cacheDir}/${MANIFEST_FILE}`, JSON.stringify(manifest, null, 2));
}
