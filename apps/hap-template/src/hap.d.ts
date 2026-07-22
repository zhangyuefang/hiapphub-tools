/** HiAppHub Shell 注入的 Bridge API 类型声明 */
interface HapBridge {
  pluginId: string;
  fs: {
    readFile(path: string): Promise<Uint8Array>;
    readTextFile(path: string): Promise<string>;
    writeFile(path: string, data: Uint8Array): Promise<void>;
    writeTextFile(path: string, content: string): Promise<void>;
    exists(path: string): Promise<boolean>;
    remove(path: string): Promise<void>;
    readDir(path: string): Promise<Array<{ name: string; path: string; isDir: boolean; size: number }>>;
    createDir(path: string): Promise<void>;
  };
  clipboard: {
    readText(): Promise<string>;
    writeText(text: string): Promise<void>;
  };
  http: {
    fetch(url: string, options?: Record<string, unknown>): Promise<unknown>;
  };
  crypto: {
    hash(algorithm: string, data: string): Promise<string>;
    randomBytes(length: number): Promise<Uint8Array>;
  };
  storage: {
    get<T>(key: string): Promise<T | null>;
    set<T>(key: string, value: T): Promise<void>;
    remove(key: string): Promise<void>;
    clear(): Promise<void>;
  };
  ui: {
    toast(message: string, type?: "success" | "error" | "info"): void;
    copyToClipboard(text: string): Promise<void>;
    theme: "light" | "dark";
  };
  i18n: {
    t(key: string, fallback?: string): string;
    locale: string;
  };
  window: {
    create(options: {
      subId: string;
      title: string;
      url: string;
      width?: number;
      height?: number;
    }): Promise<void>;
    close(subId: string): Promise<void>;
  };
  tray: {
    setIcon(iconPath: string): Promise<void>;
    setTooltip(text: string): Promise<void>;
    setMenu(items: Array<{ id: string; label: string; enabled?: boolean; separator?: boolean }>): Promise<void>;
    onAction(callback: (menuItemId: string) => void): void;
    onClick(callback: () => void): void;
    show(): Promise<void>;
    hide(): Promise<void>;
  };
}

interface Window {
  hap: HapBridge;
}
