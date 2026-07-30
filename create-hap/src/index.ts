import { initCommand } from './commands/init.js';
import { addCommand } from './commands/add.js';

const HELP = `
  create-hap — HiAppHub Project Scaffolding CLI

  Usage:
    create-hap init [name] [options]   Create a new workspace
    create-hap add [name] [options]    Add project to workspace
    create-hap [name] [options]        Same as "add" (backward compat)

  Options:
    --type <type>    Project type (hap-app, hal-module, hap, hal, hpl)
    -y, --defaults   Use default values (non-interactive)
    --help, -h       Show this help message
`;

const [command, ...rest] = process.argv.slice(2);

async function main(): Promise<void> {
  if (command === '--help' || command === '-h') {
    console.log(HELP);
    return;
  }
  switch (command) {
    case 'init':
      await initCommand(rest);
      break;
    case 'add':
      await addCommand(rest);
      break;
    default:
      await addCommand(process.argv.slice(2));
      break;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
