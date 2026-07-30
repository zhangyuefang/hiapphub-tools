# HiAppHub Tools

HiAppHub 开发工具链，面向开发者。

## 包含工具

| 工具 | 说明 |
|---|---|
| `mcp-server/` | MCP Server（Cursor/IDE 集成） |
| `vite-plugin-hap-dev/` | Vite 开发插件（Bridge Mock + DevTools WS） |
| `create-hap/` | `npm create hap` 脚手架 |
| `hap-template-engine/` | 模板引擎 |
| `sdk/` | JavaScript/TypeScript SDK |
| `ui/` | UI 组件库 |

## 安装

```bash
pnpm install
```

## 使用

```bash
# 创建新项目
npm create hap

# Vite 插件（在应用的 vite.config.ts 中引入）
import hapDev from '@hiapphub/vite-plugin-hap-dev';
```

## 许可证

MIT
