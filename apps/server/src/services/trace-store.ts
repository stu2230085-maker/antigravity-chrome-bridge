import { DEFAULT_TRACE_BUFFER_SIZE, type TraceEntry } from '@antigravity-bridge/protocol';
import type { BridgeEventBus } from './event-bus.js';

export interface TraceStats {
  total: number;
  successCount: number;
  errorCount: number;
  successRate: number;
  avgDurationMs: number;
  p95DurationMs: number;
}

const EMPTY_TRACE_STATS: TraceStats = {
  total: 0,
  successCount: 0,
  errorCount: 0,
  successRate: 100,
  avgDurationMs: 0,
  p95DurationMs: 0,
};

export class TraceStore {
  private readonly maxEntries: number;
  private readonly entries: (TraceEntry | undefined)[];
  private head = 0;
  private count = 0;
  private cachedStats: TraceStats | null = null;

  constructor(
    maxEntries = DEFAULT_TRACE_BUFFER_SIZE,
    private readonly eventBus?: BridgeEventBus,
  ) {
    this.maxEntries =
      Number.isFinite(maxEntries) && maxEntries >= 1
        ? Math.floor(maxEntries)
        : DEFAULT_TRACE_BUFFER_SIZE;
    this.entries = new Array(this.maxEntries);
  }

  record(entry: TraceEntry): void {
    const writeIndex = (this.head + this.count) % this.maxEntries;
    this.entries[writeIndex] = entry;
    if (this.count < this.maxEntries) {
      this.count++;
    } else {
      this.head = (this.head + 1) % this.maxEntries;
    }
    this.cachedStats = null;
    this.eventBus?.emitTrace(entry);
  }

  list(limit?: number): TraceEntry[] {
    const take =
      limit !== undefined && Number.isFinite(limit) && limit > 0
        ? Math.min(this.count, Math.floor(limit))
        : this.count;
    const result: TraceEntry[] = new Array(take);
    for (let i = 0; i < take; i++) {
      const idx = (this.head + this.count - 1 - i) % this.maxEntries;
      result[i] = this.entries[idx] as TraceEntry;
    }
    return result;
  }

  clear(): void {
    this.entries.fill(undefined);
    this.head = 0;
    this.count = 0;
    this.cachedStats = null;
  }

  get size(): number {
    return this.count;
  }

  stats(): TraceStats {
    if (this.count === 0) {
      return { ...EMPTY_TRACE_STATS };
    }
    if (this.cachedStats !== null) {
      return { ...this.cachedStats };
    }

    let successCount = 0;
    let durationSum = 0;
    const durations = new Float64Array(this.count);

    for (let i = 0; i < this.count; i++) {
      const idx = (this.head + i) % this.maxEntries;
      const entry = this.entries[idx] as TraceEntry;
      if (entry.success) successCount++;
      const d = Number.isFinite(entry.durationMs) && entry.durationMs >= 0 ? entry.durationMs : 0;
      durationSum += d;
      durations[i] = d;
    }

    durations.sort();
    const p95Idx = Math.min(this.count - 1, Math.floor(this.count * 0.95));

    this.cachedStats = {
      total: this.count,
      successCount,
      errorCount: this.count - successCount,
      successRate: Math.round((successCount / this.count) * 100),
      avgDurationMs: Math.round(durationSum / this.count),
      p95DurationMs: Math.round(durations[p95Idx] ?? 0),
    };

    return { ...this.cachedStats };
  }
}
