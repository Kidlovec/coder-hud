import { detectPlatform } from '../adapters/adapter';

describe('detectPlatform', () => {
  test('detects Claude from transcript_path', () => {
    const input = JSON.stringify({
      model: { display_name: 'Sonnet 4.6' },
      transcript_path: '/tmp/transcript.jsonl',
      context_window: { current_usage: { input_tokens: 100 }, context_window_size: 200000 },
      cwd: '/tmp',
    });
    expect(detectPlatform(input)).toBe('claude');
  });

  test('detects Codex from session_id', () => {
    const input = JSON.stringify({
      session_id: 'abc-123',
      cwd: '/tmp',
      model: 'gpt-5.4',
    });
    expect(detectPlatform(input)).toBe('codex');
  });

  test('defaults to claude for unknown JSON', () => {
    expect(detectPlatform('{}')).toBe('claude');
  });

  test('defaults to claude for non-JSON', () => {
    expect(detectPlatform('not json')).toBe('claude');
  });
});
