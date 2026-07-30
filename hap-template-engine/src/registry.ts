import * as semver from 'semver';
import type { Registry, TemplateEntry } from './types.js';

export async function fetchRegistry(url: string, timeout = 5000): Promise<Registry | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json() as Registry;
  } catch {
    return null;
  }
}

export function isCompatible(entry: TemplateEntry, sdkVersion: string): boolean {
  if (!semver.valid(sdkVersion)) return false;
  const minOk = semver.gte(sdkVersion, entry.min_sdk);
  const maxOk = entry.max_sdk === '*' || semver.lte(sdkVersion, entry.max_sdk);
  return minOk && maxOk;
}
