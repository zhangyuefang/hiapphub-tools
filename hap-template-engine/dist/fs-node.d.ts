import { F as FileSystem } from './types-eFHiz2EO.js';

declare class NodeFileSystem implements FileSystem {
    readFile(filePath: string): Promise<string>;
    writeFile(filePath: string, content: string): Promise<void>;
    mkdir(dirPath: string, opts?: {
        recursive?: boolean;
    }): Promise<void>;
    exists(filePath: string): Promise<boolean>;
    readDir(dirPath: string): Promise<string[]>;
    copyFile(src: string, dest: string): Promise<void>;
    stat(filePath: string): Promise<{
        isDirectory: boolean;
        isFile: boolean;
    }>;
    unlink(filePath: string): Promise<void>;
    rmdir(dirPath: string): Promise<void>;
}

export { NodeFileSystem };
