import { readFile } from 'fs/promises';
import { join } from 'path';
import { homedir } from 'os';
const DEFAULT_DEVTOOLS_PORT_FILE = join(homedir(), '.hiapphub', 'devtools.port');
const DEFAULT_SHELL_PORT_FILE = join(homedir(), '.hiapphub', 'shell.port');
export async function readPortFile(path) {
    try {
        const content = await readFile(path, 'utf-8');
        const data = JSON.parse(content);
        if (data.port && data.token)
            return data;
        return null;
    }
    catch {
        return null;
    }
}
export async function discoverDevTools(opts) {
    const portFile = opts?.devtoolsPortFile || DEFAULT_DEVTOOLS_PORT_FILE;
    const maxRetries = opts?.maxRetries ?? 10;
    const delay = opts?.retryDelayMs ?? 500;
    for (let i = 0; i <= maxRetries; i++) {
        const data = await readPortFile(portFile);
        if (data)
            return data;
        if (i < maxRetries)
            await sleep(delay);
    }
    throw new HiAppHubError('DISCOVERY_FAILED', `DevTools port file not found: ${portFile}`);
}
export function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}
export class HiAppHubError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'HiAppHubError';
    }
}
