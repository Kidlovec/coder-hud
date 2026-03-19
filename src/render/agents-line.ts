import { AgentActivity } from '../types';
import { colorize, colors, formatDuration } from './colors';

/**
 * Renders agent activity line:
 * ◐ explore [haiku]: Finding auth... (2m) | ✓ Task ×2
 */
export function renderAgentsLine(agents: AgentActivity[]): string | null {
  if (agents.length === 0) return null;

  const parts: string[] = [];

  for (const agent of agents) {
    const model = agent.model ? ` [${agent.model}]` : '';
    const desc = agent.description.length > 30
      ? agent.description.slice(0, 27) + '...'
      : agent.description;
    const elapsed = Math.round((Date.now() - agent.startTime) / 1000);

    if (agent.status === 'running') {
      parts.push(
        colorize(`◐ ${agent.type}${model}`, colors.yellow) +
        `: ${desc} (${formatDuration(elapsed)})`
      );
    } else {
      parts.push(colorize(`✓ ${agent.type}${model}`, colors.green));
    }
  }

  return parts.join(' | ');
}
