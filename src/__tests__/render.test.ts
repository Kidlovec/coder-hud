import { render } from '../render';
import { HudContext } from '../types';

// Strip ANSI escape codes for easier assertion
function stripAnsi(str: string): string {
  return str.replace(/\x1b\[[0-9;]*m/g, '');
}

function makeCtx(overrides: Partial<HudContext> = {}): HudContext {
  return {
    platform: 'codex',
    model: 'gpt-5.4',
    contextUsage: { usedTokens: 40000, totalTokens: 200000, percentage: 20 },
    tools: [],
    agents: [],
    todos: [],
    config: { contextFiles: 1, mcpServers: 2, skills: 0, rules: 3 },
    duration: 120,
    gitBranch: 'main',
    cwd: '/tmp/test',
    ...overrides,
  };
}

describe('render', () => {
  test('single-line mode includes model and percentage', () => {
    const output = stripAnsi(render(makeCtx()));
    expect(output).toContain('[Codex]');
    expect(output).toContain('gpt-5.4');
    expect(output).toContain('20%');
  });

  test('shows config summary', () => {
    const output = stripAnsi(render(makeCtx()));
    expect(output).toContain('1 ctx');
    expect(output).toContain('3 rules');
    expect(output).toContain('2 MCPs');
  });

  test('shows git branch', () => {
    const output = stripAnsi(render(makeCtx({ gitBranch: 'feat/test' })));
    expect(output).toContain('feat/test');
  });

  test('shows duration', () => {
    const output = stripAnsi(render(makeCtx({ duration: 342 })));
    expect(output).toContain('5m42s');
  });

  test('high context shows token details', () => {
    const ctx = makeCtx({
      contextUsage: { usedTokens: 180000, totalTokens: 200000, percentage: 90 },
    });
    const output = stripAnsi(render(ctx));
    expect(output).toContain('90%');
    expect(output).toContain('180k/200k');
  });

  test('critical context shows COMPACT warning', () => {
    const ctx = makeCtx({
      contextUsage: { usedTokens: 195000, totalTokens: 200000, percentage: 98 },
    });
    const output = stripAnsi(render(ctx));
    expect(output).toContain('COMPACT');
  });

  test('null contextUsage shows no token data', () => {
    const ctx = makeCtx({ contextUsage: null });
    const output = stripAnsi(render(ctx));
    expect(output).toContain('no token data');
  });

  test('multiline mode shows tools', () => {
    const ctx = makeCtx({
      tools: [
        { id: '1', name: 'Read', status: 'completed', startTime: Date.now() - 2000 },
        { id: '2', name: 'Read', status: 'completed', startTime: Date.now() - 1000 },
        { id: '3', name: 'Edit', target: '/foo/bar.ts', status: 'running', startTime: Date.now() },
      ],
    });
    const output = stripAnsi(render(ctx, { multiline: true }));
    expect(output).toContain('Edit: bar.ts');
    expect(output).toContain('Read ×2');
  });

  test('multiline mode shows todos', () => {
    const ctx = makeCtx({
      todos: [
        { content: 'Fix bug', status: 'completed' },
        { content: 'Write tests', status: 'in_progress' },
        { content: 'Deploy', status: 'pending' },
      ],
    });
    const output = stripAnsi(render(ctx, { multiline: true }));
    expect(output).toContain('Write tests');
    expect(output).toContain('1/3 done');
  });
});
