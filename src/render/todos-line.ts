import { TodoItem } from '../types';
import { colorize, colors } from './colors';

/**
 * Renders todo line:
 * ▸ Fix auth bug (2/5 done)
 */
export function renderTodosLine(todos: TodoItem[]): string | null {
  if (todos.length === 0) return null;

  const completed = todos.filter(t => t.status === 'completed').length;
  const inProgress = todos.find(t => t.status === 'in_progress');
  const total = todos.length;

  const parts: string[] = [];

  if (inProgress) {
    const desc = inProgress.content.length > 40
      ? inProgress.content.slice(0, 37) + '...'
      : inProgress.content;
    parts.push(colorize(`▸ ${desc}`, colors.cyan));
  }

  parts.push(colorize(`(${completed}/${total} done)`, colors.gray));

  return parts.join(' ');
}
