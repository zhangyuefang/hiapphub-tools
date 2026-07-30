const TYPE_ALIASES: Record<string, string> = {
  'hap-app': 'hap-app',
  'hal-module': 'hal-module',
  app: 'hap-app',
  hap: 'hap-app',
  hal: 'hal-module',
  hpl: 'hal-module',
  lib: 'hal-module',
  module: 'hal-module',
};

export function resolveTypeAlias(input: string | undefined): string | undefined {
  if (!input) return undefined;
  return TYPE_ALIASES[input.toLowerCase()] || input;
}

export function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
