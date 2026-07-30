import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  noExternal: ['@hiapphub/hap-template-engine'],
  banner: { js: '#!/usr/bin/env node' },
  clean: true,
});
