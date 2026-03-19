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
    let contextUsage = null;
    if (data.context_window?.used != null && data.context_window?.total != null) {
      const used = data.context_window.used;
      const total = data.context_window.total;
      contextUsage = {
        usedTokens: used,
        totalTokens: total,
        percentage: total > 0 ? Math.round((used / total) * 100) : 0,
      };
    }

    const transcript = await this.parseTranscript(data.session_id, data.cwd);

    return {
      platform: 'codex',
      model: data.model,
      contextUsage,
      cwd: data.cwd,
      sessionId: data.session_id,
      ...transcript,
    };
  }

  async parseTranscript(sessionId: string, _cwd: string): Promise<{
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
  }> {
    const tools: ToolActivity[] = [];
    const agents: AgentActivity[] = [];
    const todos: TodoItem[] = [];

    // Try to read from ~/.codex/sessions/ or history.jsonl
    const codexDir = path.join(process.env.HOME || '~', '.codex');
    const historyPath = path.join(codexDir, 'history.jsonl');
    const sessionDir = path.join(codexDir, 'sessions');

    let sessionStart: number | undefined;

    // Try session-specific file first
    if (sessionId) {
      const sessionFile = path.join(sessionDir, `${sessionId}.jsonl`);
      if (fs.existsSync(sessionFile)) {
        return this.parseJsonlFile(sessionFile);
      }
    }

    // Fall back to history.jsonl
    if (fs.existsSync(historyPath)) {
      const content = fs.readFileSync(historyPath, 'utf-8');
      const lines = content.split('\n').filter(Boolean);

      // Find lines matching current session
      for (const line of lines) {
        try {
          const entry = JSON.parse(line);
          if (sessionId && entry.session_id !== sessionId) continue;

          if (!sessionStart && entry.timestamp) {
            sessionStart = new Date(entry.timestamp).getTime();
          }

          if (entry.type === 'tool_call' || entry.event === 'tool_call') {
            tools.push({
              id: entry.id || `tool-${tools.length}`,
              name: entry.name || entry.tool || 'unknown',
              target: entry.file || entry.path,
              status: entry.status === 'error' ? 'completed' : (entry.status || 'completed'),
              startTime: entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now(),
            });
          }
        } catch { /* skip */ }
      }
    }

    return { tools, agents, todos, sessionStart };
  }

  private parseJsonlFile(filePath: string): {
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
  } {
    const tools: ToolActivity[] = [];
    const agents: AgentActivity[] = [];
    const todos: TodoItem[] = [];
    let sessionStart: number | undefined;

    const content = fs.readFileSync(filePath, 'utf-8');
    for (const line of content.split('\n').filter(Boolean)) {
      try {
        const entry = JSON.parse(line);
        if (!sessionStart && entry.timestamp) {
          sessionStart = new Date(entry.timestamp).getTime();
        }
        if (entry.type === 'tool_call' || entry.event === 'tool_call') {
          tools.push({
            id: entry.id || `tool-${tools.length}`,
            name: entry.name || entry.tool || 'unknown',
            target: entry.file || entry.path,
            status: 'completed',
            startTime: entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now(),
          });
        }
      } catch { /* skip */ }
    }

    return { tools, agents, todos, sessionStart };
  }

  async readConfig(cwd: string): Promise<ConfigInfo> {
    let contextFiles = 0;
    let mcpCount = 0;
    let skillsCount = 0;
    let rulesCount = 0;

    // Check for AGENTS.md
    if (fs.existsSync(path.join(cwd, 'AGENTS.md'))) contextFiles++;
    if (fs.existsSync(path.join(cwd, '.codex', 'AGENTS.md'))) contextFiles++;

    // Read config.toml for MCP servers
    const configPath = path.join(process.env.HOME || '~', '.codex', 'config.toml');
    if (fs.existsSync(configPath)) {
      try {
        const content = fs.readFileSync(configPath, 'utf-8');
        // Simple TOML parsing for [mcp_servers] section
        const mcpMatch = content.match(/\[mcp_servers\.([^\]]+)\]/g);
        if (mcpMatch) mcpCount = mcpMatch.length;
      } catch { /* ignore */ }
    }

    // Count skills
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
