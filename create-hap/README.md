# create-hap

HiAppHub 项目脚手架 CLI 工具。

## 安装

```bash
npm install -g create-hiapp
```

## 使用

```bash
# 创建新工作区
create-hap init my-workspace

# 在工作区中添加项目
cd my-workspace
create-hap add my-app --type hap-app

# 创建独立项目（向后兼容）
create-hap my-app --type hap-app

# 非交互模式
create-hap init my-ws -y
create-hap add my-lib --type hal-module -y
```

## 命令

| 命令 | 说明 |
|------|------|
| `init [name]` | 创建 pnpm workspace 工程 |
| `add [name]` | 添加项目到工作区（或独立创建） |

## 项目类型

| 类型 | 别名 | 说明 |
|------|------|------|
| `hap-app` | `hap`, `app` | 前端应用插件 (.hapk) |
| `hal-module` | `hal`, `hpl`, `lib`, `module` | 原生模块 (.hpl) |

## 选项

- `--type <type>` — 指定项目类型
- `-y, --defaults` — 使用默认值，跳过交互
- `-h, --help` — 显示帮助信息
