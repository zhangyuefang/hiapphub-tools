export { TemplateEngine } from './engine.js';
export type {
  FileSystem, TemplateEntry, Registry, LocalManifest,
  TemplateContext, UpgradeInfo, TemplateField,
  TemplateSchema, TemplateEngineOptions,
} from './types.js';
export {
  replaceVariables, evaluateConditionBlocks,
  filterConditionalFiles, renderJsonFile, isTextFile,
} from './renderer.js';
export { fetchRegistry, isCompatible } from './registry.js';
export { readLocalManifest, saveLocalManifest } from './cache.js';
