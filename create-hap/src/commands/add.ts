import { resolve, join } from 'node:path';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { TemplateEngine, type TemplateContext } from '@hiapphub/hap-template-engine';
import { prompt, selectFromList, closeRL } from '../prompts.js';
import { resolveTypeAlias, generateUUID } from '../compat.js';
import { createCliEngine } from '../engine-factory.js';

const PROJECT_TYPES = [
  { value: 'hap-app', display: 'hap-app     — Frontend application (.hapk)' },
  { value: 'hal-module', display: 'hal-module  — Native module (.hpl)' },
];

export async function addCommand(args: string[]): Promise<void> {
  console.log('\n  🚀 create-hap add — Add Project to Workspace\n');

  const useDefaults = args.includes('--defaults') || args.includes('-y');
  const typeIdx = args.indexOf('--type');
  const rawType = typeIdx !== -1 ? args[typeIdx + 1] : undefined;
  const typeArg = resolveTypeAlias(rawType);
  const skipArgs = new Set(['--defaults', '-y', '--type', rawType].filter(Boolean));
  const nameArg = args.find((a) => !skipArgs.has(a) && !a.startsWith('-'));

  const name = useDefaults
    ? nameArg || 'my-hap-app'
    : await prompt('  Project name', nameArg || 'my-hap-app');

  const templateName = useDefaults
    ? typeArg || 'hap-app'
    : typeArg || await selectFromList('Project type', PROJECT_TYPES);

  const description = useDefaults
    ? 'A HiAppHub module'
    : await prompt('  Description', 'A HiAppHub module');

  const cwd = process.cwd();
  const inWorkspace = existsSync(join(cwd, 'hap-workspace.json'));
  const targetDir = inWorkspace
    ? resolve(cwd, 'apps', name)
    : resolve(cwd, name);

  if (existsSync(targetDir)) {
    console.error(`\n  ❌ Directory "${name}" already exists.\n`);
    process.exit(1);
  }

  const engine = createCliEngine();
  const hapType = templateName === 'hal-module' ? 'hpl' : 'hap';
  const ctx: TemplateContext = {
    name,
    id: name,
    description,
    type: hapType,
    uuid: generateUUID(),
    crate_name: name.replace(/-/g, '_'),
    framework: templateName === 'hap-app' ? 'react' : undefined,
  };

  await engine.render(templateName, targetDir, ctx);

  if (inWorkspace) {
    appendToWorkspaceJson(cwd, name, hapType, ctx.uuid);
  }

  console.log(`\n  ✅ Project created at: ${targetDir}`);
  console.log(`\n  Next steps:`);
  if (!inWorkspace) console.log(`    cd ${name}`);
  if (templateName === 'hal-module') {
    console.log('    cargo build --release');
  } else {
    console.log('    pnpm install');
    console.log('    pnpm dev');
  }
  console.log('');
  closeRL();
}

function appendToWorkspaceJson(workspaceDir: string, name: string, type: string, uuid: string): void {
  const wsPath = join(workspaceDir, 'hap-workspace.json');
  try {
    const raw = readFileSync(wsPath, 'utf-8');
    const ws = JSON.parse(raw);
    if (!Array.isArray(ws.projects)) ws.projects = [];
    ws.projects.push({ id: name, type, uuid, path: `apps/${name}` });
    writeFileSync(wsPath, JSON.stringify(ws, null, 2) + '\n');
  } catch {
    // workspace file parse error - skip update
  }
}
