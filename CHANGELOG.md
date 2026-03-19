# Changelog

## v0.2.0 — 2026-03-20

### Claude Code 插件支持 + 费用显示

**新增功能:**
- `.claude-plugin/plugin.json` 插件清单，支持 `/plugin install` 分发
- 解析 Claude Code 完整 stdin 结构：`cost`（USD 费用、代码行增删）、`used_percentage`、`session_id`、`version`
- 状态栏新增费用显示：`$0.0847 +156/-23`
- 优先使用 Claude Code 预计算的 `used_percentage`，fallback 到手动计算

**claude-hud 兼容性:**
- `statusLine` 是单值字段，coder-hud 与 claude-hud 不能同时生效
- 新增 `scripts/switch-hud.sh` 脚本，支持在两者之间快速切换
- README 新增兼容性说明和功能对比表

**清理:**
- 移除未使用的 `smol-toml` 依赖

---

## v0.1.0 — 2026-03-20

### 初始版本

**架构决策:**
- 采用统一适配器架构 (adapter pattern)，而非参考文档中"先做 Codex 再做 Gemini"的分阶段方案
- 原因: 三平台核心渲染逻辑完全相同，只是数据源不同，统一做成本更低
- 参考文档第五节"统一架构设计建议"的 HudContext 接口设计

**与参考方案的差异:**

| 参考方案 | 实际实现 | 变更原因 |
|----------|----------|----------|
| P0 先做 Codex | 三平台同时实现 | 适配器模式下增量成本极低 |
| Gemini 用 Extension + /hud 命令 | 直接支持 stdin JSON 和 /stats 文本解析 | Extension 需等 Gemini CLI 更新，stdin 方式更通用 |
| 使用 smol-toml 解析 Codex config.toml | 用正则匹配 [mcp_servers.*] | 减少依赖，TOML 结构简单 |
| 单独的 config-reader.ts | 每个 adapter 各自实现 readConfig | 三平台配置差异大，统一 reader 反而更复杂 |

**实现内容:**
- 三平台适配器: Claude Code, Codex CLI, Gemini CLI
- 自动平台检测 (基于 stdin JSON 结构)
- 渲染模块: session-line, tools-line, agents-line, todos-line
- Context 进度条颜色阈值 (绿<70%, 黄70-85%, 红>85%, 红+⚠>95%)
- Demo 模式 (`--demo`) 和多行模式 (`--multiline`)
- 24 个单元测试全部通过
