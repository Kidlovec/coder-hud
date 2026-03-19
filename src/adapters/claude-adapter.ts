import * as fs from 'fs';
import * as path from 'path';
import {
  HudAdapter,
  HudContext,
  ClaudeStdinData,
  ToolActivity,
  AgentActivity,
  TodoItem,
  ConfigInfo,
  CostInfo,
} from '../types';

export class ClaudeAdapter implements HudAdapter {
  readonly platform = 'claude' as const;

  async parseStdin(raw: string): Promise<Partial<HudContext>> {
    const data: ClaudeStdinData = JSON.parse(raw);
    const used = data.context_window.current_usage.input_tokens;
    const total = data.context_window.context_window_size;
    // Prefer pre-calculated percentage from Claude Code if available
    const percentage = data.context_window.used_percentage
      ?? (total > 0 ? Math.round((used / total) * 100) : 0);

    const transcript = await this.parseTranscript(data.transcript_path, data.cwd);

    let cost: CostInfo | undefined;
    if (data.cost) {
      cost = {
        totalCostUsd: data.cost.total_cost_usd,
        totalDurationMs: data.cost.total_duration_ms,
        linesAdded: data.cost.total_lines_added,
        linesRemoved: data.cost.total_lines_removed,
      };
    }

    return {
      platform: 'claude',
      model: data.model.display_name,
      contextUsage: {
        usedTokens: used,
        totalTokens: total,
        percentage,
      },
      cost,
      cwd: data.cwd,
      sessionId: data.session_id,
      ...transcript,
    };
  }

  async parseTranscript(transcriptPath: string, _cwd: string): Promise<{
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
  }> {
    const tools: ToolActivity[] = [];
    const agents: AgentActivity[] = [];
    let todos: TodoItem[] = [];
    let sessionStart: number | undefined;

    if (!transcriptPath || !fs.existsSync(transcriptPath)) {
      return { tools, agents, todos, sessionStart };
    }

    const content = fs.readFileSync(transcriptPath, 'utf-8');
    const lines = content.split('\n').filter(Boolean);

    const toolMap = new Map<string, ToolActivity>();

    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (!sessionStart && entry.timestamp) {
          sessionStart = new Date(entry.timestamp).getTime();
        }

        // Parse tool_use blocks
        if (entry.type === 'assistant' && entry.message?.content) {
          for (const block of entry.message.content) {
            if (block.type === 'tool_use') {
              const tool: ToolActivity = {
                id: block.id,
                name: block.name,
                target: this.extractTarget(block),
                status: 'running',
                startTime: entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now(),
              };
              toolMap.set(block.id, tool);
            }
          }
        }

        // Parse tool_result blocks
        if (entry.type === 'tool_result' || (entry.role === 'tool' && entry.content)) {
          const resultId = entry.tool_use_id || entry.id;
          if (resultId && toolMap.has(resultId)) {
            const tool = toolMap.get(resultId)!;
            tool.status = 'completed';
            tool.endTime = entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now();
          }
        }

        // Parse agent/task blocks
        if (block_isAgent(entry)) {
          agents.push({
            id: entry.id || `agent-${agents.length}`,
            type: entry.type || 'Task',
            model: entry.model,
            description: entry.description || '',
            status: entry.status === 'completed' ? 'completed' : 'running',
            startTime: entry.timestamp ? new Date(entry.timestamp).getTime() : Date.now(),
          });
        }

        // Parse TodoWrite — keep only the last one
        if (entry.type === 'assistant' && entry.message?.content) {
          for (const block of entry.message.content) {
            if (block.type === 'tool_use' && block.name === 'TodoWrite' && block.input?.todos) {
              todos = block.input.todos.map((t: any) => ({
                content: t.content || t.title || '',
                status: t.status || 'pending',
              }));
            }
          }
        }
      } catch {
        // skip malformed lines
      }
    }

    return {
      tools: Array.from(toolMap.values()),
      agents,
      todos,
      sessionStart,
    };
  }

  async readConfig(cwd: string): Promise<ConfigInfo> {
    let claudeMdCount = 0;
    let rulesCount = 0;
    let mcpCount = 0;
    let hooksCount = 0;

    // Count CLAUDE.md files from cwd upward
    let dir = cwd;
    while (dir !== path.dirname(dir)) {
      if (fs.existsSync(path.join(dir, 'CLAUDE.md'))) claudeMdCount++;
      dir = path.dirname(dir);
    }

    // Count rules
    const rulesDir = path.join(cwd, '.claude', 'rules');
    if (fs.existsSync(rulesDir)) {
      rulesCount = countFiles(rulesDir, '.md');
    }

    // Count MCP servers from settings
    const settingsPath = path.join(
      process.env.HOME || '~',
      '.claude',
      'settings.json'
    );
    if (fs.existsSync(settingsPath)) {
      try {
        const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
        if (settings.mcpServers) {
          mcpCount = Object.keys(settings.mcpServers).length;
        }
        if (settings.hooks) {
          hooksCount = Array.isArray(settings.hooks)
            ? settings.hooks.length
            : Object.keys(settings.hooks).length;
        }
      } catch { /* ignore */ }
    }

    // Count MCP from .mcp.json
    const mcpJsonPath = path.join(cwd, '.mcp.json');
    if (fs.existsSync(mcpJsonPath)) {
      try {
        const mcp = JSON.parse(fs.readFileSync(mcpJsonPath, 'utf-8'));
        if (mcp.mcpServers) mcpCount += Object.keys(mcp.mcpServers).length;
      } catch { /* ignore */ }
    }

    return {
      contextFiles: claudeMdCount,
      mcpServers: mcpCount,
      skills: hooksCount,
      rules: rulesCount,
    };
  }

  private extractTarget(block: any): string | undefined {
    if (block.input?.file_path) return block.input.file_path;
    if (block.input?.path) return block.input.path;
    if (block.input?.command) return block.input.command.slice(0, 40);
    return undefined;
  }
}

function block_isAgent(entry: any): boolean {
  return (
    entry.type === 'Task' ||
    entry.type === 'agent' ||
    (entry.message?.content?.[0]?.type === 'tool_use' &&
      entry.message.content[0].name === 'Agent')
  );
}

function countFiles(dir: string, ext: string): number {
  let count = 0;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith(ext)) count++;
      if (entry.isDirectory()) count += countFiles(path.join(dir, entry.name), ext);
    }
  } catch { /* ignore */ }
  return count;
}
