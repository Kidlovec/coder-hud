import { HudAdapter, Platform } from '../types';

const adapters = new Map<Platform, HudAdapter>();

export function registerAdapter(adapter: HudAdapter): void {
  adapters.set(adapter.platform, adapter);
}

export function getAdapter(platform: Platform): HudAdapter {
  const adapter = adapters.get(platform);
  if (!adapter) {
    throw new Error(`No adapter registered for platform: ${platform}`);
  }
  return adapter;
}

export function detectPlatform(stdinRaw: string): Platform {
  try {
    const data = JSON.parse(stdinRaw);
    // Claude Code sends model.display_name and transcript_path
    if (data.transcript_path || data.model?.display_name) {
      return 'claude';
    }
    // Codex CLI sends session_id
    if (data.session_id) {
      return 'codex';
    }
  } catch {
    // not JSON
  }
  // Default / fallback — check env vars
  if (process.env.GEMINI_CLI) {
    return 'gemini';
  }
  if (process.env.CODEX_SESSION_ID) {
    return 'codex';
  }
  return 'claude';
}
