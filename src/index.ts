#!/usr/bin/env node

import { registerAdapter, getAdapter, detectPlatform } from './adapters/adapter';
import { ClaudeAdapter } from './adapters/claude-adapter';
import { CodexAdapter } from './adapters/codex-adapter';
import { GeminiAdapter } from './adapters/gemini-adapter';
import { render } from './render';
import { getGitBranch } from './git';
import { HudContext, Platform } from './types';

// Register all adapters
registerAdapter(new ClaudeAdapter());
registerAdapter(new CodexAdapter());
registerAdapter(new GeminiAdapter());

function readStdinSync(): string {
  const chunks: Buffer[] = [];
  try {
    const BUFSIZE = 4096;
    const buf = Buffer.alloc(BUFSIZE);
    let bytesRead: number;
    const fd = process.stdin.fd;

    // Non-blocking read with timeout
    while (true) {
      try {
        bytesRead = require('fs').readSync(fd, buf, 0, BUFSIZE, null);
        if (bytesRead === 0) break;
        chunks.push(Buffer.from(buf.subarray(0, bytesRead)));
      } catch {
        break;
      }
    }
  } catch {
    // stdin not available
  }
  return Buffer.concat(chunks).toString('utf-8').trim();
}

async function watchMode(platform: Platform, multiline: boolean, intervalMs: number): Promise<void> {
  if (platform === 'codex') {
    const adapter = getAdapter('codex') as CodexAdapter;
    const clearScreen = '\x1B[2J\x1B[H';

    const tick = async () => {
      const sessionFile = adapter.findLatestSession();
      if (!sessionFile) {
        process.stdout.write(clearScreen + '\x1B[90mWaiting for Codex session...\x1B[0m\n');
        return;
      }

      const parsed = adapter.parseSessionFile(sessionFile);
      const cwd = process.cwd();
      const config = await adapter.readConfig(cwd);
      const gitBranch = getGitBranch(cwd);
      const duration = parsed.sessionStart
        ? Math.round((Date.now() - parsed.sessionStart) / 1000)
        : 0;

      const ctx: HudContext = {
        platform: 'codex',
        model: parsed.model || 'unknown',
        contextUsage: parsed.contextUsage || null,
        tools: parsed.tools,
        agents: parsed.agents,
        todos: parsed.todos,
        config,
        duration,
        gitBranch,
        cwd,
        sessionId: parsed.sessionId,
      };

      process.stdout.write(clearScreen + render(ctx, { multiline: true }) + '\n');
    };

    await tick();
    setInterval(() => { tick().catch(() => {}); }, intervalMs);

    // Keep the process alive
    await new Promise<void>(() => {});
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const multiline = args.includes('--multiline') || args.includes('-m');
  const forcePlatform = args.find(a => a.startsWith('--platform='))?.split('=')[1] as Platform | undefined;
  const demoMode = args.includes('--demo');
  const watchFlag = args.includes('--watch') || args.includes('-w');
  const intervalArg = args.find(a => a.startsWith('--interval='))?.split('=')[1];
  const intervalMs = intervalArg ? parseInt(intervalArg, 10) * 1000 : 2000;

  // Watch mode: poll session files and refresh display
  if (watchFlag) {
    const platform = forcePlatform || 'codex';
    await watchMode(platform, multiline, intervalMs);
    return;
  }

  let stdinRaw = '';
  if (!process.stdin.isTTY) {
    stdinRaw = readStdinSync();
  }

  // Demo mode for testing
  if (demoMode) {
    const demoCtx: HudContext = {
      platform: (forcePlatform || 'codex') as Platform,
      model: forcePlatform === 'gemini' ? 'gemini-2.5-pro' : forcePlatform === 'claude' ? 'Sonnet 4.6' : 'gpt-5.4',
      contextUsage: { usedTokens: 37000, totalTokens: 200000, percentage: 19 },
      cost: { totalCostUsd: 0.0847, linesAdded: 156, linesRemoved: 23 },
      tools: [
        { id: '1', name: 'Read', status: 'completed', startTime: Date.now() - 5000 },
        { id: '2', name: 'Read', status: 'completed', startTime: Date.now() - 4000 },
        { id: '3', name: 'Edit', target: 'auth.ts', status: 'running', startTime: Date.now() - 1000 },
        { id: '4', name: 'Grep', status: 'completed', startTime: Date.now() - 3000 },
      ],
      agents: [
        { id: 'a1', type: 'Explore', model: 'haiku', description: 'Finding auth middleware...', status: 'running', startTime: Date.now() - 120000 },
      ],
      todos: [
        { content: 'Fix auth bug', status: 'completed' },
        { content: 'Update tests', status: 'in_progress' },
        { content: 'Write docs', status: 'pending' },
        { content: 'Deploy', status: 'pending' },
      ],
      config: { contextFiles: 2, mcpServers: 3, skills: 1, rules: 5 },
      duration: 342,
      gitBranch: 'feat/auth-fix',
      cwd: process.cwd(),
    };

    process.stdout.write(render(demoCtx, { multiline }) + '\n');
    return;
  }

  // Detect platform and parse
  const platform = forcePlatform || detectPlatform(stdinRaw);
  const adapter = getAdapter(platform);

  const partial = stdinRaw
    ? await adapter.parseStdin(stdinRaw)
    : { platform, model: 'unknown', cwd: process.cwd() };

  const cwd = partial.cwd || process.cwd();
  const config = await adapter.readConfig(cwd);
  const gitBranch = getGitBranch(cwd);

  const sessionStart = partial.tools?.[0]?.startTime;
  const duration = sessionStart
    ? Math.round((Date.now() - sessionStart) / 1000)
    : 0;

  const ctx: HudContext = {
    platform: partial.platform || platform,
    model: partial.model || 'unknown',
    contextUsage: partial.contextUsage || null,
    cost: partial.cost,
    tools: partial.tools || [],
    agents: partial.agents || [],
    todos: partial.todos || [],
    config,
    duration,
    gitBranch,
    cwd,
    sessionId: partial.sessionId,
  };

  process.stdout.write(render(ctx, { multiline }) + '\n');
}

main().catch(() => process.exit(0));
