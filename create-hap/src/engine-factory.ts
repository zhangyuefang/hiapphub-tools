import { resolve, join } from 'node:path';
import { homedir } from 'node:os';
import { TemplateEngine } from '@hiapphub/hap-template-engine';
import { NodeFileSystem } from '@hiapphub/hap-template-engine/node';

const REGISTRY_URL = 'https://registry.hiapphub.com/v1/templates/registry.json';
const SDK_VERSION = '0.1.0';

export function createCliEngine(): TemplateEngine {
  return new TemplateEngine({
    fs: new NodeFileSystem(),
    cacheDir: join(homedir(), '.hap-cache', 'templates'),
    registryUrl: REGISTRY_URL,
    sdkVersion: SDK_VERSION,
    fallbackTemplateDir: resolve(import.meta.dirname, '../templates'),
    offline: !process.env.HAP_ONLINE,
  });
}
