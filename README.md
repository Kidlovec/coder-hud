# coder-hud

Unified HUD (Heads-Up Display) for CLI coding tools — 在终端状态栏实时显示 Claude Code / Codex CLI / Gemini CLI 的使用量和会话状态。

## 效果预览

**单行模式** (statusline):
```
[Codex] gpt-5.4 | ██░░░░░░░░ 19% | 2 ctx · 5 rules · 3 MCPs | feat/auth-fix | ⏱ 5m42s
```

**多行模式** (TUI / tmux panel):
```
[Claude] Sonnet 4.6 | █████████░ 90% (180k/200k) | 3 rules · 2 MCPs | main | ⏱ 12m
◐ Edit: auth.ts | ✓ Read ×3 | ✓ Grep ×2
◐ Explore [haiku]: Finding auth middleware... (2m)
▸ Update tests (1/4 done)
```

**Context 进度条颜色阈值:**

| 使用率 | 颜色 | 额外提示 |
|--------|------|----------|
| < 70% | 绿色 | — |
| 70-85% | 黄色 | — |
| 85-95% | 红色 | 显示 token 明细 (如 180k/200k) |
| > 95% | 红色 | ⚠ COMPACT 警告 |

## 与 claude-hud 的兼容性

Claude Code 的 `statusLine` 是**单值字段**（不是数组），同一时刻只能有一个 statusline 插件生效。如果你已经安装了 [claude-hud](https://github.com/jarrodwatts/claude-hud)，安装 coder-hud 后两者会冲突。

**切换方式：**

```bash
# 查看当前使用的 statusline
./scripts/switch-hud.sh status

# 切换到 coder-hud
./scripts/switch-hud.sh coder-hud

# 切回 claude-hud
./scripts/switch-hud.sh claude-hud
```

> 需要 `jq`。切换后新开 Claude Code 会话即生效。

**区别对比：**

| | claude-hud | coder-hud |
|---|---|---|
| 平台 | 仅 Claude Code | Claude + Codex + Gemini |
| 费用显示 | ❌ | ✅ `$0.08 +156/-23` |
| 工具/代理追踪 | ✅ | ✅ |
| 待办事项 | ✅ | ✅ |
| 多行模式 | ✅ | ✅ |
| 成熟度 | 稳定 | 新项目 |

## 安装

### 方式一：Claude Code 插件安装（推荐）

```bash
# 1. 添加 marketplace（首次）
/plugin marketplace add kidlovec/coder-hud

# 2. 安装插件
/plugin install coder-hud@coder-hud

# 项目级安装（团队共享）
/plugin install coder-hud@coder-hud --scope project
```

### 方式二：手动配置 statusline

```bash
git clone https://github.com/kidlovec/coder-hud.git
cd coder-hud
npm install && npm run build
```

然后在 `~/.claude/settings.json` 中添加：

```json
{
  "statusLine": {
    "type": "command",
    "command": "node /absolute/path/to/coder-hud/dist/index.js",
    "padding": 2
  }
}
```

### 方式三：npm 全局安装

```bash
# 从源码
cd coder-hud && npm install && npm run build && npm link

# 之后可直接使用
coder-hud --demo
```

## 使用方式

### 1. Demo 模式 — 快速查看效果

```bash
# 单行（默认）
coder-hud --demo

# 多行
coder-hud --demo --multiline

# 指定平台
coder-hud --demo --platform=claude
coder-hud --demo --platform=codex
coder-hud --demo --platform=gemini
```

### 2. 接入 Claude Code

**方式 A：插件安装（见上方）** — 安装后自动生效，无需手动配置。

**方式 B：手动 statusline 配置**

在 `~/.claude/settings.json` 中配置：

```json
{
  "statusLine": {
    "type": "command",
    "command": "node /path/to/coder-hud/dist/index.js",
    "padding": 2
  }
}
```

Claude Code 每次 assistant 消息后通过 stdin 发送 JSON（约 300ms 去抖），coder-hud 解析后输出状态行到 stdout。

**stdin 数据结构**（Claude Code 传入）:

```jsonc
{
  "model": { "id": "claude-opus-4-6", "display_name": "Opus" },
  "context_window": {
    "context_window_size": 200000,
    "used_percentage": 19,
    "current_usage": {
      "input_tokens": 8500,
      "output_tokens": 1200,
      "cache_creation_input_tokens": 5000,
      "cache_read_input_tokens": 2000
    }
  },
  "cost": {
    "total_cost_usd": 0.0123,
    "total_duration_ms": 45000,
    "total_lines_added": 156,
    "total_lines_removed": 23
  },
  "transcript_path": "/path/to/transcript.jsonl",
  "cwd": "/current/working/directory",
  "session_id": "abc123...",
  "version": "2.1.79"
  // 可选字段：vim, agent, worktree（仅在相关功能激活时存在）
}
```

### 3. 接入 Codex CLI（statusline）

在 `~/.codex/config.toml` 中配置：

```toml
[tui]
status_line = [{ command = "node /path/to/coder-hud/dist/index.js" }]
```

Codex CLI 通过 stdin 传入 `{ session_id, cwd, model, context_window }` JSON。

### 4. 接入 Gemini CLI

Gemini CLI 目前无原生 statusline API（参见 [Issue #8191](https://github.com/google-gemini/gemini-cli/issues/8191)），可用以下方式：

**方式 A：非交互式管道**

```bash
gemini -p "your prompt" --output-format stream-json 2>&1 | coder-hud --platform=gemini
```

**方式 B：tmux 旁路监控**

```bash
# 窗口 1：正常使用 gemini
gemini

# 窗口 2：定时拉取状态
watch -n 2 'gemini /stats 2>&1 | coder-hud --platform=gemini --multiline'
```

### 5. 管道模式 — 手动传入 JSON

```bash
# Claude Code 格式
echo '{"model":{"display_name":"Sonnet 4.6"},"context_window":{"current_usage":{"input_tokens":37000},"context_window_size":200000},"transcript_path":"","cwd":"."}' | coder-hud

# Codex CLI 格式
echo '{"session_id":"abc-123","cwd":".","model":"gpt-5.4","context_window":{"used":80000,"total":200000}}' | coder-hud
```

## CLI 参数

| 参数 | 说明 |
|------|------|
| `--demo` | 使用内置演示数据，无需 stdin |
| `--multiline` / `-m` | 多行输出（显示工具、代理、待办） |
| `--platform=claude\|codex\|gemini` | 强制指定平台（默认自动检测） |

## 平台支持情况

| 能力 | Claude Code | Codex CLI | Gemini CLI |
|------|:-----------:|:---------:|:----------:|
| Statusline 集成 | ✅ 原生 | ✅ 原生 | ❌ 无 API |
| Token 使用量 | ✅ 精确 | ✅ 精确 | ⚠️ 仅 stream-json |
| 工具活动追踪 | ✅ transcript | ⚠️ history.jsonl | ❌ |
| 代理/子任务 | ✅ | ⚠️ | ❌ |
| 配置统计 | ✅ CLAUDE.md + MCP | ✅ AGENTS.md + skills | ✅ GEMINI.md + extensions |

## 项目结构

```
src/
├── index.ts                  # 入口 + 平台检测 + demo 模式
├── types.ts                  # 统一 HudContext 接口
├── git.ts                    # Git branch 读取
├── adapters/
│   ├── adapter.ts            # 适配器注册 + 自动检测
│   ├── claude-adapter.ts     # Claude Code 适配器
│   ├── codex-adapter.ts      # Codex CLI 适配器
│   └── gemini-adapter.ts     # Gemini CLI 适配器
├── render/
│   ├── index.ts              # 渲染入口（单行/多行）
│   ├── session-line.ts       # 主状态行
│   ├── tools-line.ts         # 工具活动行
│   ├── agents-line.ts        # 代理活动行
│   ├── todos-line.ts         # 待办事项行
│   └── colors.ts             # ANSI 颜色 + 进度条
└── __tests__/                # 24 个单元测试
```

## 开发

```bash
npm install          # 安装依赖
npm run build        # 编译 TypeScript
npm test             # 运行测试
npm run lint         # 类型检查
```

## License

MIT
