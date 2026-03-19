import { HudContext } from '../types';
import { renderSessionLine } from './session-line';
import { renderToolsLine } from './tools-line';
import { renderAgentsLine } from './agents-line';
import { renderTodosLine } from './todos-line';

export interface RenderOptions {
  multiline?: boolean;  // true = output all lines; false = single line only
}

/**
 * Render the HUD output.
 * - Single-line mode (default): only session line, suitable for statusline
 * - Multi-line mode: all available lines, suitable for TUI/tmux panel
 */
export function render(ctx: HudContext, opts: RenderOptions = {}): string {
  const sessionLine = renderSessionLine(ctx);

  if (!opts.multiline) {
    return sessionLine;
  }

  const lines: string[] = [sessionLine];

  const toolsLine = renderToolsLine(ctx.tools);
  if (toolsLine) lines.push(toolsLine);

  const agentsLine = renderAgentsLine(ctx.agents);
  if (agentsLine) lines.push(agentsLine);

  const todosLine = renderTodosLine(ctx.todos);
  if (todosLine) lines.push(todosLine);

  return lines.join('\n');
}
