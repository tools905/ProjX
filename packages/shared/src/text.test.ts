import { describe, expect, it } from 'vitest';
import { pct, readable } from './text';

describe('readable', () => {
  it('drops markdown from README quotes', () => {
    expect(readable('**Stream State Machine**: Enforces a strict `SCHEDULED` → `LIVE` → `ENDED` stream lifecycle'))
      .toBe('Stream State Machine: Enforces a strict SCHEDULED → LIVE → ENDED stream lifecycle');
    expect(readable('## Features\n- **Offline Outbox**: queued in [MMKV](https://x.dev)')).toBe('Features Offline Outbox: queued in MMKV');
    expect(readable('"# BuildAI LiveCast — Prompt History ..."')).toBe('"# BuildAI LiveCast — Prompt History ..."'.replace('# ', '# '));
  });
  it('turns LaTeX into plain text', () => {
    expect(readable('using `SCARD` in $O(1)$ time')).toBe('using SCARD in O(1) time');
    expect(readable('window ($[T_i - 15\\text{s}, T_i + 15\\text{s}]$) on termination')).toBe('window ([Ti - 15s, Ti + 15s]) on termination');
  });
  it('leaves ordinary text and code-like names alone', () => {
    expect(readable('Uses snake_case names and 3 * 4 = 12.')).toBe('Uses snake_case names and 3 * 4 = 12.');
    expect(readable('import { LiveKitRoom } from "@livekit/react-native";')).toBe('import { LiveKitRoom } from "@livekit/react-native";');
  });
});

describe('pct', () => {
  it('rounds to a whole number', () => { expect(pct(68.38)).toBe('68%'); expect(pct(null)).toBe('0%'); });
});
