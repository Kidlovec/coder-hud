import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { CodexAdapter } from '../adapters/codex-adapter';

describe('CodexAdapter', () => {
  const originalHome = process.env.HOME;

  afterEach(() => {
    process.env.HOME = originalHome;
  });

  test('parses nested session files and extracts token, tools, and todos', async () => {
    const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coder-hud-home-'));
    process.env.HOME = homeDir;

    const sessionId = '019d076f-13a0-70d3-82aa-33a5d990e77d';
    const sessionDir = path.join(homeDir, '.codex', 'sessions', '2026', '03', '20');
    fs.mkdirSync(sessionDir, { recursive: true });

    const sessionFile = path.join(
      sessionDir,
      `rollout-2026-03-20T02-50-13-${sessionId}.jsonl`,
    );

    const lines = [
      JSON.stringify({
        timestamp: '2026-03-19T18:50:13.291Z',
        type: 'session_meta',
        payload: { id: sessionId, timestamp: '2026-03-19T18:50:13.291Z' },
      }),
      JSON.stringify({
        timestamp: '2026-03-19T18:50:39.101Z',
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'exec_command',
          call_id: 'call_readme',
          arguments: JSON.stringify({
            cmd: "sed -n '1,220p' README.md",
            workdir: '/Users/kidlovec/coder-hud',
          }),
        },
      }),
      JSON.stringify({
        timestamp: '2026-03-19T18:50:39.290Z',
        type: 'response_item',
        payload: {
          type: 'function_call_output',
          call_id: 'call_readme',
          output: 'ok',
        },
      }),
      JSON.stringify({
        timestamp: '2026-03-19T18:50:44.315Z',
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'update_plan',
          call_id: 'call_plan',
          arguments: JSON.stringify({
            plan: [
              { step: 'Inspect adapter', status: 'completed' },
              { step: 'Fix Codex parser', status: 'in_progress' },
            ],
          }),
        },
      }),
      JSON.stringify({
        timestamp: '2026-03-19T18:50:44.371Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { total_tokens: 23925 },
            model_context_window: 258400,
          },
        },
      }),
    ];

    fs.writeFileSync(sessionFile, lines.join('\n') + '\n');

    const adapter = new CodexAdapter();
    const result = await adapter.parseStdin(JSON.stringify({
      session_id: sessionId,
      cwd: '/Users/kidlovec/coder-hud',
      model: 'gpt-5.4',
    }));

    expect(result.contextUsage).toEqual({
      usedTokens: 23925,
      totalTokens: 258400,
      percentage: 9,
    });
    expect(result.tools).toEqual([
      expect.objectContaining({
        name: 'Read',
        target: 'README.md',
        status: 'completed',
      }),
    ]);
    expect(result.todos).toEqual([
      { content: 'Inspect adapter', status: 'completed' },
      { content: 'Fix Codex parser', status: 'in_progress' },
    ]);
  });
});
