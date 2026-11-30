import { DEFAULT_TRACE_BUFFER_SIZE, type TraceEntry } from '@antigravity-bridge/protocol';
import type { BridgeEventBus } from './event-bus.js';

export class TraceStore {
  private readonly maxEntries: number;
  private readonly entries: TraceEntry[] = [];

  constructor(
    maxEntries = DEFAULT_TRACE_BUFFER_SIZE,
    private readonly eventBus?: BridgeEventBus,
  ) {
    this.maxEntries =
      Number.isFinite(maxEntries) && maxEntries >= 1
        ? Math.floor(maxEntries)
        : DEFAULT_TRACE_BUFFER_SIZE;
  }

  record(entry: TraceEntry): void {
    if (this.entries.length >= this.maxEntries) {
      this.entries.shift();
    }
    this.entries.push(entry);
    this.eventBus?.emitTrace(entry);
  }

  list(limit?: number): TraceEntry[] {
    const items = [...this.entries].reverse();
    if (limit !== undefined && Number.isFinite(limit) && limit > 0) {
      return items.slice(0, Math.floor(limit));
    }
    return items;
  }

  clear(): void {
    this.entries.length = 0;
  }

  get size(): number {
    return this.entries.length;
  }
}
