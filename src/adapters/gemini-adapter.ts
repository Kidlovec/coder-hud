import * as fs from 'fs';
import * as path from 'path';
import {
  HudAdapter,
  HudContext,
  ToolActivity,
  AgentActivity,
  TodoItem,
  ConfigInfo,
} from '../types';

/**
 * Gemini CLI adapter.
 *
 * Gemini CLI has no native statusline API. This adapter:
 * - Parses stdin JSON if invoked via stream-json mode
 * - Falls back to environment variables and config file scanning
 * - Reads ~/.gemini/settings.json for extension/MCP info
 */
export class GeminiAdapter implements HudAdapter {
  readonly platform = 'gemini' as const;

  async parseStdin(raw: string): Promise<Partial<HudContext>> {
    let model = 'gemini';
    let cwd = process.cwd();

    try {
      const data = JSON.parse(raw);
      model = data.model || data.model_name || model;
      cwd = data.cwd || cwd;

      // Gemini stream-json may include token info
      if (data.usage_metadata) {
        const used = data.usage_metadata.prompt_token_count || 0;
        const total = data.usage_metadata.total_token_count || 128000;
        return {
          platform: 'gemini',
          model,
          cwd,
          contextUsage: {
            usedTokens: used,
            totalTokens: total,
            percentage: total > 0 ? Math.round((used / total) * 100) : 0,
          },
          tools: [],
          agents: [],
          todos: [],
        };
      }
    } catch {
      // Not JSON — might be plain text from /stats
      const parsed = this.parseStatsOutput(raw);
      if (parsed) return parsed;
    }

    return {
      platform: 'gemini',
      model,
      cwd,
      contextUsage: null,
      tools: [],
      agents: [],
      todos: [],
    };
  }

  /**
   * Parse output from Gemini CLI `/stats` command.
   * Format example:
   *   Model: gemini-2.5-pro
   *   Input tokens: 12345
   *   Output tokens: 678
   *   Total tokens: 13023
   */
  private parseStatsOutput(raw: string): Partial<HudContext> | null {
    const modelMatch = raw.match(/Model:\s*(.+)/i);
    const inputMatch = raw.match(/Input tokens?:\s*(\d+)/i);
    const totalMatch = raw.match(/Total tokens?:\s*(\d+)/i);

    if (!modelMatch && !inputMatch) return null;

    const model = modelMatch?.[1]?.trim() || 'gemini';
    const used = parseInt(inputMatch?.[1] || '0', 10);
    const total = parseInt(totalMatch?.[1] || '0', 10);

    return {
      platform: 'gemini',
      model,
      contextUsage: total > 0 ? {
        usedTokens: used,
        totalTokens: total,
        percentage: Math.round((used / total) * 100),
      } : null,
      tools: [],
      agents: [],
      todos: [],
    };
  }

  async readConfig(cwd: string): Promise<ConfigInfo> {
    let contextFiles = 0;
    let mcpCount = 0;
    let extensionsCount = 0;
    let rulesCount = 0;

    // Count GEMINI.md files
    if (fs.existsSync(path.join(cwd, 'GEMINI.md'))) contextFiles++;

    // Walk up for GEMINI.md
    let dir = cwd;
    while (dir !== path.dirname(dir)) {
      if (fs.existsSync(path.join(dir, 'GEMINI.md'))) contextFiles++;
      dir = path.dirname(dir);
    }
    // Deduplicate if cwd itself was counted
    if (contextFiles > 0) contextFiles = Math.max(1, contextFiles - 1);

    // Read ~/.gemini/settings.json
    const settingsPath = path.join(
      process.env.HOME || '~',
      '.gemini',
      'settings.json'
    );
    if (fs.existsSync(settingsPath)) {
      try {
        const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
        if (settings.mcpServers) {
          mcpCount = Object.keys(settings.mcpServers).length;
        }
      } catch { /* ignore */ }
    }

    // Count extensions in ~/.gemini/extensions/
    const extDir = path.join(process.env.HOME || '~', '.gemini', 'extensions');
    if (fs.existsSync(extDir)) {
      try {
        extensionsCount = fs.readdirSync(extDir, { withFileTypes: true })
          .filter(e => e.isDirectory()).length;
      } catch { /* ignore */ }
    }

    return {
      contextFiles,
      mcpServers: mcpCount,
      skills: extensionsCount,
      rules: rulesCount,
    };
  }
}
