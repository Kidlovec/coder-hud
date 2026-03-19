import { ToolActivity } from '../types';
import { colorize, colors } from './colors';
import * as path from 'path';

/**
 * Renders tool activity line:
 * ◐ Edit: auth.ts | ✓ Read ×3 | ✓ Grep ×2
 */
export function renderToolsLine(tools: ToolActivity[]): string | null {
  if (tools.length === 0) return null;

  // Group completed tools by name
  const completed = new Map<string, number>();
  const running: ToolActivity[] = [];

  for (const tool of tools) {
    if (tool.status === 'running') {
      running.push(tool);
    } else {
      completed.set(tool.name, (completed.get(tool.name) || 0) + 1);
    }
  }

  const parts: string[] = [];

  // Show running tools first
  for (const tool of running) {
    const target = tool.target ? `: ${path.basename(tool.target)}` : '';
    parts.push(colorize(`◐ ${tool.name}${target}`, colors.yellow));
  }

  // Show completed tool summaries
  for (const [name, count] of completed) {
    const countStr = count > 1 ? ` ×${count}` : '';
    parts.push(colorize(`✓ ${name}${countStr}`, colors.green));
  }

  return parts.join(' | ');
}
