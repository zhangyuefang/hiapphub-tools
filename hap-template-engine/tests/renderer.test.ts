import { describe, it, expect } from 'vitest';
import {
  replaceVariables, evaluateConditionBlocks,
  filterConditionalFiles, renderJsonFile, isTextFile,
} from '../src/renderer.js';
import type { TemplateContext } from '../src/types.js';

const baseCtx: TemplateContext = {
  name: 'my-app',
  id: 'my-app',
  type: 'hap',
  uuid: '550e8400-e29b-41d4-a716-446655440000',
  framework: 'react',
  react: true,
  typescript: true,
};

describe('replaceVariables', () => {
  it('replaces simple variables', () => {
    expect(replaceVariables('Hello {{name}}!', baseCtx)).toBe('Hello my-app!');
  });

  it('applies kebab filter', () => {
    const ctx = { ...baseCtx, name: 'myApp' };
    expect(replaceVariables('{{name | kebab}}', ctx)).toBe('my-app');
  });

  it('applies pascal filter', () => {
    const ctx = { ...baseCtx, name: 'my-app' };
    expect(replaceVariables('{{name | pascal}}', ctx)).toBe('MyApp');
  });

  it('applies snake filter', () => {
    const ctx = { ...baseCtx, name: 'myApp' };
    expect(replaceVariables('{{name | snake}}', ctx)).toBe('my_app');
  });

  it('applies upper filter', () => {
    const ctx = { ...baseCtx, name: 'my-app' };
    expect(replaceVariables('{{name | upper}}', ctx)).toBe('MY_APP');
  });

  it('returns empty string for unknown keys', () => {
    expect(replaceVariables('{{unknown}}', baseCtx)).toBe('');
  });
});

describe('evaluateConditionBlocks', () => {
  it('keeps content when condition is true', () => {
    const input = `line1\n// {{#if react}}\nreact code\n// {{/if}}\nline2`;
    const result = evaluateConditionBlocks(input, baseCtx, 'ts');
    expect(result).toBe('line1\nreact code\nline2');
  });

  it('removes content when condition is false', () => {
    const input = `line1\n// {{#if vanilla}}\nvanilla code\n// {{/if}}\nline2`;
    const result = evaluateConditionBlocks(input, baseCtx, 'ts');
    expect(result).toBe('line1\nline2');
  });

  it('handles nested conditions', () => {
    const input = [
      'top',
      '// {{#if react}}',
      'react-outer',
      '// {{#if typescript}}',
      'react-ts',
      '// {{/if}}',
      '// {{/if}}',
      'bottom',
    ].join('\n');
    const result = evaluateConditionBlocks(input, baseCtx, 'ts');
    expect(result).toBe('top\nreact-outer\nreact-ts\nbottom');
  });

  it('removes nested block when parent is false', () => {
    const input = [
      'top',
      '// {{#if vanilla}}',
      'vanilla-outer',
      '// {{#if typescript}}',
      'vanilla-ts',
      '// {{/if}}',
      '// {{/if}}',
      'bottom',
    ].join('\n');
    const result = evaluateConditionBlocks(input, baseCtx, 'ts');
    expect(result).toBe('top\nbottom');
  });

  it('handles CSS comment syntax', () => {
    const input = `body {}\n/* {{#if react}} */\n.react {}\n/* {{/if}} */\nfooter {}`;
    const result = evaluateConditionBlocks(input, baseCtx, 'css');
    expect(result).toBe('body {}\n.react {}\nfooter {}');
  });

  it('handles HTML comment syntax', () => {
    const input = `<div>\n<!-- {{#if react}} -->\n<React/>\n<!-- {{/if}} -->\n</div>`;
    const result = evaluateConditionBlocks(input, baseCtx, 'html');
    expect(result).toBe('<div>\n<React/>\n</div>');
  });
});

describe('filterConditionalFiles', () => {
  it('keeps files matching condition', () => {
    const files = [
      { relativePath: '[react]App.tsx', sourcePath: '[react]App.tsx', content: 'react' },
      { relativePath: '[vanilla]App.tsx', sourcePath: '[vanilla]App.tsx', content: 'vanilla' },
    ];
    const result = filterConditionalFiles(files, baseCtx);
    expect(result).toHaveLength(1);
    expect(result[0].relativePath).toBe('App.tsx');
    expect(result[0].sourcePath).toBe('[react]App.tsx');
    expect(result[0].content).toBe('react');
  });

  it('handles negation', () => {
    const files = [
      { relativePath: '[!react]fallback.ts', sourcePath: '[!react]fallback.ts', content: 'fb' },
      { relativePath: '[!vanilla]main.ts', sourcePath: '[!vanilla]main.ts', content: 'main' },
    ];
    const result = filterConditionalFiles(files, baseCtx);
    expect(result).toHaveLength(1);
    expect(result[0].relativePath).toBe('main.ts');
  });

  it('handles multiple conditions', () => {
    const files = [
      { relativePath: '[react][typescript]App.tsx', sourcePath: '[react][typescript]App.tsx', content: 'rt' },
      { relativePath: '[react][!typescript]App.jsx', sourcePath: '[react][!typescript]App.jsx', content: 'rj' },
    ];
    const result = filterConditionalFiles(files, baseCtx);
    expect(result).toHaveLength(1);
    expect(result[0].relativePath).toBe('App.tsx');
  });

  it('passes files without conditions', () => {
    const files = [{ relativePath: 'index.ts', sourcePath: 'index.ts', content: 'idx' }];
    const result = filterConditionalFiles(files, baseCtx);
    expect(result).toEqual(files);
  });
});

describe('renderJsonFile', () => {
  it('replaces variables and formats JSON', () => {
    const input = '{\n  "name": "{{name}}",\n  "version": "0.1.0"\n}\n';
    const result = renderJsonFile(input, baseCtx, 'json');
    const parsed = JSON.parse(result);
    expect(parsed.name).toBe('my-app');
    expect(parsed.version).toBe('0.1.0');
  });

  it('handles conditional blocks in JSON', () => {
    const input = [
      '{',
      '  "name": "{{name}}"',
      '  // {{#if react}}',
      '  ,"react": "^19.0.0"',
      '  // {{/if}}',
      '}',
    ].join('\n');
    const result = renderJsonFile(input, baseCtx, 'json');
    const parsed = JSON.parse(result);
    expect(parsed.react).toBe('^19.0.0');
  });
});

describe('isTextFile', () => {
  it('recognizes TypeScript files as text', () => {
    expect(isTextFile('app.ts')).toBe(true);
    expect(isTextFile('component.tsx')).toBe(true);
  });

  it('recognizes dotfiles as text', () => {
    expect(isTextFile('.gitignore')).toBe(true);
    expect(isTextFile('.prettierrc')).toBe(true);
  });

  it('recognizes .DS_Store as binary', () => {
    expect(isTextFile('.DS_Store')).toBe(false);
  });

  it('recognizes unknown extensions as binary', () => {
    expect(isTextFile('image.png')).toBe(false);
    expect(isTextFile('font.woff2')).toBe(false);
  });
});
