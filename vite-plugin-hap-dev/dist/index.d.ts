import { Plugin } from 'vite';

interface HapDevOptions {
    devtools?: boolean;
    manifest?: string;
    devtoolsPort?: number;
}
declare function hapDev(options?: HapDevOptions): Plugin;

export { type HapDevOptions, hapDev as default, hapDev };
