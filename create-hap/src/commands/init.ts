import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { TemplateEngine, type TemplateContext } from '@hiapphub/hap-template-engine';
import { NodeFileSystem } from '@hiapphub/hap-template-engine/node';
import { prompt, closeRL } from '../prompts.js';
import { generateUUID } from '../compat.js';
import { createCliEngine } from '../engine-factory.js';

export async function initCommand(args: string[]): Promise<void> {
  console.log('\n  🚀 create-hap init — Create HAP Workspace\n');

  const useDefaults = args.includes('--defaults') || args.includes('-y');
  const skipArgs = new Set(['--defaults', '-y']);
  const nameArg = args.find((a) => !skipArgs.has(a) && !a.startsWith('-'));

  const name = useDefaults
    ? nameArg || 'my-hap-workspace'
    : await prompt('  Workspace name', nameArg || 'my-hap-workspace');

  const description = useDefaults
    ? 'A HAP workspace'
    : await prompt('  Description', 'A HAP workspace');

  const author = useDefaults ? '' : await prompt('  Author', '');

  const targetDir = resolve(process.cwd(), name);
  if (existsSync(targetDir)) {
    console.error(`\n  ❌ Directory "${name}" already exists.\n`);
    process.exit(1);
  }

  const engine = createCliEngine();
  const ctx: TemplateContext = {
    name,
    id: name,
    description,
    author,
    type: 'workspace',
    uuid: generateUUID(),
  };

  await engine.render('workspace', targetDir, ctx);

  console.log(`\n  ✅ Workspace created at: ${targetDir}`);
  console.log(`\n  Next steps:`);
  console.log(`    cd ${name}`);
  console.log('    pnpm install');
  console.log('    create-hap add <project-name>');
  console.log('');
  closeRL();
}
