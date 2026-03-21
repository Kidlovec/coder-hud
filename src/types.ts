/**
 * Unified HUD types for multi-platform CLI tools.
 * Supports Claude Code, Codex CLI, and Gemini CLI.
 */

export type Platform = 'claude' | 'codex' | 'gemini';

export interface ToolActivity {
  id: string;
  name: string;
  target?: string;
  status: 'running' | 'completed';
  startTime: number;
  endTime?: number;
}

export interface AgentActivity {
  id: string;
  type: string;
  model?: string;
  description: string;
  status: 'running' | 'completed';
  startTime: number;
}

export interface TodoItem {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
}

export interface ContextUsage {
  usedTokens: number;
  totalTokens: number;
  percentage: number;
}

export interface ConfigInfo {
  contextFiles: number;  // CLAUDE.md / AGENTS.md / GEMINI.md count
  mcpServers: number;
  skills: number;        // Codex skills / Gemini extensions / Claude hooks
  rules: number;
}

export interface CostInfo {
  totalCostUsd?: number;
  totalDurationMs?: number;
  linesAdded?: number;
  linesRemoved?: number;
}

export interface HudContext {
  platform: Platform;
  model: string;
  contextUsage: ContextUsage | null;
  cost?: CostInfo;
  tools: ToolActivity[];
  agents: AgentActivity[];
  todos: TodoItem[];
  config: ConfigInfo;
  duration: number;       // seconds
  gitBranch?: string;
  sessionId?: string;
  cwd: string;
}

// ---- Claude Code stdin types ----

export interface ClaudeStdinData {
  model: { id?: string; display_name: string };
  context_window: {
    context_window_size: number;
    used_percentage?: number;
    remaining_percentage?: number;
    current_usage: {
      input_tokens: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
  cost?: {
    total_cost_usd?: number;
    total_duration_ms?: number;
    total_lines_added?: number;
    total_lines_removed?: number;
  };
  transcript_path: string;
  cwd: string;
  session_id?: string;
  version?: string;
}

// ---- Codex CLI stdin types ----

export interface CodexStdinData {
  session_id?: string;
  cwd: string;
  model: string;
  context_window?: {
    used?: number;
    total?: number;
  };
  workspace?: Record<string, unknown>;
}

// ---- Adapter interface ----

export interface HudAdapter {
  platform: Platform;
  parseStdin(raw: string): Promise<Partial<HudContext>>;
  parseTranscript?(sessionId: string, cwd: string): Promise<{
    tools: ToolActivity[];
    agents: AgentActivity[];
    todos: TodoItem[];
    sessionStart?: number;
    contextUsage?: ContextUsage | null;
  }>;
  readConfig(cwd: string): Promise<ConfigInfo>;
}
