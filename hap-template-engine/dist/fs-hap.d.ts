import { F as FileSystem } from './types-eFHiz2EO.js';

declare class HapFileSystem implements FileSystem {
    private get hapFs();
    readFile(path: string): Promise<string>;
    writeFile(path: string, content: string): Promise<void>;
    mkdir(path: string, opts?: {
        recursive?: boolean;
    }): Promise<void>;
    exists(path: string): Promise<boolean>;
    readDir(path: string): Promise<string[]>;
    copyFile(src: string, dest: string): Promise<void>;
    stat(path: string): Promise<{
        isDirectory: boolean;
        isFile: boolean;
    }>;
    unlink(path: string): Promise<void>;
}

export { HapFileSystem };
