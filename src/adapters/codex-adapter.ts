import * as fs from 'fs';
import * as path from 'path';
import {
  HudAdapter,
  HudContext,
  CodexStdinData,
  ToolActivity,
  AgentActivity,
  TodoItem,
  ConfigInfo,
} from '../types';

export class CodexAdapter implements HudAdapter {
  readonly platform = 'codex' as const;

  async parseStdin(raw: string): Promise<Partial<HudContext>> {
    const data: CodexStdinData = JSON.parse(raw);
    const transcript = await this.parseTranscript(data.session_id || '', data.cwd);
    const contextUsage = this.parseContextUsage(data) || transcript.contextUsage || null;

    return {
      platform: 'codex',
      model: data.model,
      contextUsage,
      cwd: data.cwd,
      sessionId: data.session_id,
      tools: transcript.tools,
      agents: transcript.agents,
      todos: transcript.todos,
    };
  }

  async parseTranscript(sessionId: string, _cwd: string): Promise<{
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
    contextUsage?: HudContext['contextUsage'];
  }> {
    const codexDir = path.join(process.env.HOME || '~', '.codex');
    const historyPath = path.join(codexDir, 'history.jsonl');
    const sessionDir = path.join(codexDir, 'sessions');

    if (sessionId && fs.existsSync(sessionDir)) {
      const sessionFile = this.findSessionFile(sessionDir, sessionId);
      if (sessionFile) {
        return this.parseJsonlFile(sessionFile);
      }
    }

    if (fs.existsSync(historyPath)) {
      let sessionStart: number | undefined;
      const content = fs.readFileSync(historyPath, 'utf-8');
      const lines = content.split('\n').filter(Boolean);

      for (const line of lines) {
        try {
          const entry = JSON.parse(line);
          if (sessionId && entry.session_id !== sessionId) continue;
          if (!sessionStart && typeof entry.ts === 'number') {
            sessionStart = entry.ts * 1000;
          }
        } catch { /* skip */ }
      }

      return { tools: [], agents: [], todos: [], sessionStart, contextUsage: null };
    }

    return { tools: [], agents: [], todos: [], contextUsage: null };
  }

  private parseContextUsage(data: CodexStdinData): HudContext['contextUsage'] {
    if (data.context_window?.used != null && data.context_window?.total != null) {
      const used = data.context_window.used;
      const total = data.context_window.total;
      return {
        usedTokens: used,
        totalTokens: total,
        percentage: total > 0 ? Math.round((used / total) * 100) : 0,
      };
    }

    return null;
  }

  private findSessionFile(sessionDir: string, sessionId: string): string | null {
    const stack = [sessionDir];

    while (stack.length > 0) {
      const currentDir = stack.pop();
      if (!currentDir) continue;

      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(currentDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
          continue;
        }
        if (entry.isFile() && entry.name.endsWith(`${sessionId}.jsonl`)) {
          return fullPath;
        }
      }
    }

    return null;
  }

  private parseJsonlFile(filePath: string): {
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
    contextUsage?: HudContext['contextUsage'];
  } {
    const toolsById = new Map<string, ToolActivity>();
    const agents: AgentActivity[] = [];
    let todos: TodoItem[] = [];
    let sessionStart: number | undefined;
    let contextUsage: HudContext['contextUsage'] = null;

    const content = fs.readFileSync(filePath, 'utf-8');
    for (const line of content.split('\n').filter(Boolean)) {
      try {
        const entry = JSON.parse(line);
        if (!sessionStart && entry.timestamp) {
          sessionStart = new Date(entry.timestamp).getTime();
        }
        if (entry.type === 'session_meta' && !sessionStart && entry.payload?.timestamp) {
          sessionStart = new Date(entry.payload.timestamp).getTime();
        }
        if (entry.type === 'event_msg' && entry.payload?.type === 'token_count') {
          const used = entry.payload.info?.total_token_usage?.total_tokens;
          const total = entry.payload.info?.model_context_window;
          if (used != null && total != null) {
            contextUsage = {
              usedTokens: used,
              totalTokens: total,
              percentage: total > 0 ? Math.round((used / total) * 100) : 0,
            };
          }
          continue;
        }
        if (entry.type === 'response_item' && entry.payload?.type === 'function_call') {
          const callId = entry.payload.call_id || entry.payload.id || `tool-${toolsById.size}`;
          const name = entry.payload.name || 'unknown';
          const args = this.parseJson(entry.payload.arguments);

          if (name === 'update_plan') {
            todos = this.extractTodos(args.plan);
            continue;
          }

          toolsById.set(callId, {
            id: callId,
            name: this.formatToolName(name, args),
            target: this.extractToolTarget(name, args),
            status: 'running',
            startTime: entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now(),
          });
          continue;
        }
        if (entry.type === 'response_item' && entry.payload?.type === 'function_call_output') {
          const callId = entry.payload.call_id;
          const tool = callId ? toolsById.get(callId) : undefined;
          if (tool) {
            tool.status = 'completed';
            tool.endTime = entry.timestamp ? new Date(entry.timestamp).getTime() : undefined;
          }
        }
      } catch { /* skip */ }
    }

    return {
      tools: Array.from(toolsById.values()),
      agents,
      todos,
      sessionStart,
      contextUsage,
    };
  }

  private parseJson(raw: string): Record<string, any> {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }

  private extractTodos(plan: any): TodoItem[] {
    if (!Array.isArray(plan)) return [];
    return plan
      .filter(item => typeof item?.step === 'string' && typeof item?.status === 'string')
      .map(item => ({
        content: item.step,
        status: item.status,
      }));
  }

  private formatToolName(name: string, args: Record<string, any>): string {
    if (name === 'exec_command') {
      const cmd = typeof args.cmd === 'string' ? args.cmd.trim() : '';
      if (/^(rg|grep)\b/.test(cmd)) return 'Grep';
      if (/^(sed|cat|head|tail|ls|pwd|wc|find|nl)\b/.test(cmd)) return 'Read';
      if (/^(npm|pnpm|yarn|bun|jest|vitest|pytest|cargo test|go test)\b/.test(cmd)) return 'Test';
      if (/^git\b/.test(cmd)) return 'Git';
      return 'Shell';
    }

    if (name === 'apply_patch') return 'Patch';
    if (name === 'view_image') return 'View';
    if (name === 'write_stdin') return 'TTY';

    return name
      .split('_')
      .map(part => part ? part[0].toUpperCase() + part.slice(1) : part)
      .join(' ');
  }

  private extractToolTarget(name: string, args: Record<string, any>): string | undefined {
    if (typeof args.path === 'string') return args.path;
    if (typeof args.file_path === 'string') return args.file_path;
    if (typeof args.workdir === 'string' && name !== 'exec_command') return args.workdir;

    if (name === 'exec_command' && typeof args.cmd === 'string') {
      const match = args.cmd.match(/([~./A-Za-z0-9_-]+(?:\/[A-Za-z0-9._-]+)+|[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+)/);
      if (match) return match[1];
    }

    return undefined;
  }

  findLatestSession(): string | null {
    const sessionDir = path.join(process.env.HOME || '~', '.codex', 'sessions');
    if (!fs.existsSync(sessionDir)) return null;

    let latest: { path: string; mtime: number } | null = null;
    const stack = [sessionDir];

    while (stack.length > 0) {
      const dir = stack.pop()!;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch { continue; }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          stack.push(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.jsonl')) {
          try {
            const stat = fs.statSync(fullPath);
            if (!latest || stat.mtimeMs > latest.mtime) {
              latest = { path: fullPath, mtime: stat.mtimeMs };
            }
          } catch { /* skip */ }
        }
      }
    }

    return latest?.path || null;
  }

  parseSessionFile(filePath: string): {
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
    contextUsage?: HudContext['contextUsage'];
    model?: string;
    sessionId?: string;
  } {
    const result = this.parseJsonlFile(filePath);
    // Extract session_id from filename (last UUID segment)
    const match = filePath.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/);
    const sessionId = match?.[1];

    // Read model from config.toml since session files don't include it
    let model: string | undefined;
    try {
      const configPath = path.join(process.env.HOME || '~', '.codex', 'config.toml');
      const content = fs.readFileSync(configPath, 'utf-8');
      const modelMatch = content.match(/^\s*model\s*=\s*"([^"]+)"/m);
      if (modelMatch) model = modelMatch[1];
    } catch { /* skip */ }

    return { ...result, model, sessionId };
  }

  async readConfig(cwd: string): Promise<ConfigInfo> {
    let contextFiles = 0;
    let mcpCount = 0;
    let skillsCount = 0;
    let rulesCount = 0;

    if (fs.existsSync(path.join(cwd, 'AGENTS.md'))) contextFiles++;
    if (fs.existsSync(path.join(cwd, '.codex', 'AGENTS.md'))) contextFiles++;

    const configPath = path.join(process.env.HOME || '~', '.codex', 'config.toml');
    if (fs.existsSync(configPath)) {
      try {
        const content = fs.readFileSync(configPath, 'utf-8');
        const mcpMatch = content.match(/\[mcp_servers\.([^\]]+)\]/g);
        if (mcpMatch) mcpCount = mcpMatch.length;
      } catch { /* ignore */ }
    }

    const skillsDirs = [
      path.join(cwd, '.codex', 'skills'),
      path.join(process.env.HOME || '~', '.codex', 'skills'),
    ];
    for (const dir of skillsDirs) {
      if (fs.existsSync(dir)) {
        try {
          const entries = fs.readdirSync(dir);
          skillsCount += entries.length;
        } catch { /* ignore */ }
      }
    }

    return {
      contextFiles,
      mcpServers: mcpCount,
      skills: skillsCount,
      rules: rulesCount,
    };
  }
}
