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

## 已知问题与限制

| 问题 | 状态 | 说明 |
|------|------|------|
| Gemini CLI 无原生 statusline API | 已知限制 | 等待 Google Issue #8191 实现 |
| Gemini token 数据仅 stream-json 模式可获取 | 已知限制 | 交互式模式下显示 "no token data" |
| Codex session transcript 格式未稳定 | 需关注 | 依赖 ~/.codex/sessions/ 和 history.jsonl |
| 非 TTY 环境下 stdin 同步读取可能阻塞 | 低优先级 | 生产使用时由宿主 CLI 管道传入，不会阻塞 |

## 渲染阈值验证

| Context % | 预期颜色 | 实际 | 额外显示 |
|-----------|----------|------|----------|
| 20% | 绿色 | ✓ | 无 |
| 75% | 黄色 | ✓ | 无 |
| 90% | 红色 | ✓ | token 明细 |
| 98% | 红色 | ✓ | ⚠ COMPACT |
