import { createInterface, type Interface } from 'node:readline';

let rl: Interface | null = null;

function getRL(): Interface {
  if (!rl) rl = createInterface({ input: process.stdin, output: process.stdout });
  return rl;
}

export function closeRL(): void {
  rl?.close();
  rl = null;
}

export function prompt(question: string, defaultVal = ''): Promise<string> {
  return new Promise((resolve) => {
    const suffix = defaultVal ? ` (${defaultVal})` : '';
    getRL().question(`${question}${suffix}: `, (answer) => {
      resolve(answer.trim() || defaultVal);
    });
  });
}

export async function selectFromList(label: string, items: { value: string; display: string }[], defaultIdx = 0): Promise<string> {
  console.log(`\n  ${label}:`);
  items.forEach((item, i) => console.log(`    ${i + 1}. ${item.display}`));
  const choice = await prompt(`\n  Select (1-${items.length})`, String(defaultIdx + 1));
  const idx = parseInt(choice, 10) - 1;
  return items[idx >= 0 && idx < items.length ? idx : defaultIdx].value;
}
