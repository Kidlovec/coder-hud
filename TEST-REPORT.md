# coder-hud 测试报告

## 测试环境

- Node.js: v22+
- TypeScript: 5.5
- 测试框架: Jest + ts-jest
- 日期: 2026-03-20

## 单元测试结果

```
Test Suites: 3 passed, 3 total
Tests:       24 passed, 24 total
```

### 测试覆盖

| 测试文件 | 测试数 | 覆盖内容 |
|----------|--------|----------|
| `colors.test.ts` | 8 | formatTokens, formatDuration, progressBar 颜色阈值 |
| `adapter.test.ts` | 4 | 平台自动检测 (Claude/Codex/未知JSON/非JSON) |
| `render.test.ts` | 12 | 单行/多行渲染、context 百分比阈值、工具/待办显示 |

## 集成测试 (手动验证)

### Demo 模式

```bash
# 三平台 demo 输出
node dist/index.js --demo                          # Codex 默认
node dist/index.js --demo --platform=claude         # Claude
node dist/index.js --demo --platform=gemini         # Gemini
node dist/index.js --demo --multiline               # 多行模式（工具/代理/待办）
```

全部正常输出，进度条颜色和 token 显示符合预期。

### Stdin 管道测试

```bash
# Claude stdin 高 context 场景 (93%)
echo '{"model":{"display_name":"Sonnet 4.6"},...,"input_tokens":185000,...}' | node dist/index.js
# 结果: 红色进度条 93% (185k/200k)

# Codex stdin 临界场景 (98%)
echo '{"session_id":"abc-123","model":"gpt-5.4","context_window":{"used":195000,"total":200000}}' | node dist/index.js
# 结果: 红色进度条 98% (195k/200k) ⚠ COMPACT
```

### 费用显示测试 (v0.2.0)

```bash
# Claude demo 带费用
node dist/index.js --demo --platform=claude
# 结果: [Claude] Sonnet 4.6 | ██░░░░░░░░ 19% | ... | $0.0847 +156/-23 | feat/auth-fix | ⏱ 5m42s

# 无费用数据时不显示（Codex/Gemini）
node dist/index.js --demo --platform=codex
# 结果: 无费用段，不影响其他字段
```

### 切换脚本测试 (v0.2.0)

```bash
./scripts/switch-hud.sh status
# 结果: 正确显示当前 statusline command

./scripts/switch-hud.sh coder-hud
# 结果: settings.json 中 statusLine.command 更新为 coder-hud 路径

./scripts/switch-hud.sh claude-hud
# 结果: settings.json 中 statusLine.command 恢复为 claude-hud 插件路径
```

### Claude Code 完整 stdin 解析测试 (v0.2.0)

```bash
echo '{"model":{"id":"claude-opus-4-6","display_name":"Opus"},"context_window":{"context_window_size":200000,"used_percentage":42,"current_usage":{"input_tokens":84000,"output_tokens":3000}},"cost":{"total_cost_usd":0.1234,"total_lines_added":200,"total_lines_removed":50},"transcript_path":"","cwd":"."}' | node dist/index.js
# 结果: [Claude] Opus | ████░░░░░░ 42% | $0.1234 +200/-50 | main
# 验证: 优先使用 used_percentage (42%) 而非手动计算 (84000/200000=42%)
```

## 已知问题与限制

| 问题 | 状态 | 说明 |
|------|------|------|
| Gemini CLI 无原生 statusline API | 已知限制 | 等待 Google Issue #8191 实现 |
| Gemini token 数据仅 stream-json 模式可获取 | 已知限制 | 交互式模式下显示 "no token data" |
| Codex session transcript 格式未稳定 | 需关注 | 依赖 ~/.codex/sessions/ 和 history.jsonl |
| 非 TTY 环境下 stdin 同步读取可能阻塞 | 低优先级 | 生产使用时由宿主 CLI 管道传入，不会阻塞 |
| statusLine 单值限制 | 已知限制 | 与 claude-hud 互斥，用 switch-hud.sh 切换 |

## 渲染阈值验证

| Context % | 预期颜色 | 实际 | 额外显示 |
|-----------|----------|------|----------|
| 20% | 绿色 | ✓ | 无 |
| 42% | 绿色 | ✓ | 无 (used_percentage 优先) |
| 75% | 黄色 | ✓ | 无 |
| 90% | 红色 | ✓ | token 明细 |
| 98% | 红色 | ✓ | ⚠ COMPACT |
