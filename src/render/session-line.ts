import { HudContext } from '../types';
import { colorize, colors, progressBar, formatTokens, formatDuration } from './colors';

/**
 * Renders the main session line:
 * [Model] ████░░░░░░ 19% | 3 rules · 2 MCPs | ⏱ 5m
 */
export function renderSessionLine(ctx: HudContext): string {
  const parts: string[] = [];

  // Platform + Model
  const platformTag = ctx.platform.charAt(0).toUpperCase() + ctx.platform.slice(1);
  parts.push(colorize(`[${platformTag}]`, colors.bold, colors.cyan) + ' ' +
    colorize(ctx.model, colors.bold));

  // Context usage bar
  if (ctx.contextUsage) {
    const pct = ctx.contextUsage.percentage;
    const bar = progressBar(pct);
    let pctStr = `${pct}%`;

    // Show token details when usage is high
    if (pct >= 85) {
      pctStr += ` (${formatTokens(ctx.contextUsage.usedTokens)}/${formatTokens(ctx.contextUsage.totalTokens)})`;
    }
    if (pct > 95) {
      pctStr += colorize(' ⚠ COMPACT', colors.red, colors.bold);
    }

    parts.push(`${bar} ${pctStr}`);
  } else {
    parts.push(colorize('no token data', colors.gray));
  }

  // Config summary
  const configParts: string[] = [];
  if (ctx.config.contextFiles > 0) configParts.push(`${ctx.config.contextFiles} ctx`);
  if (ctx.config.rules > 0) configParts.push(`${ctx.config.rules} rules`);
  if (ctx.config.mcpServers > 0) configParts.push(`${ctx.config.mcpServers} MCPs`);
  if (ctx.config.skills > 0) configParts.push(`${ctx.config.skills} skills`);
  if (configParts.length > 0) {
    parts.push(colorize(configParts.join(' · '), colors.gray));
  }

  // Cost (Claude Code)
  if (ctx.cost?.totalCostUsd != null && ctx.cost.totalCostUsd > 0) {
    const costStr = `$${ctx.cost.totalCostUsd.toFixed(4)}`;
    const linesStr = (ctx.cost.linesAdded != null || ctx.cost.linesRemoved != null)
      ? ` +${ctx.cost.linesAdded ?? 0}/-${ctx.cost.linesRemoved ?? 0}`
      : '';
    parts.push(colorize(`${costStr}${linesStr}`, colors.gray));
  }

  // Git branch
  if (ctx.gitBranch) {
    parts.push(colorize(ctx.gitBranch, colors.magenta));
  }

  // Duration
  if (ctx.duration > 0) {
    parts.push(colorize(`⏱ ${formatDuration(ctx.duration)}`, colors.gray));
  }

  return parts.join(' | ');
}
