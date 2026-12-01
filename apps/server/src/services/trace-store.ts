import { DEFAULT_TRACE_BUFFER_SIZE, type TraceEntry } from '@antigravity-bridge/protocol';
import type { BridgeEventBus } from './event-bus.js';

export class TraceStore {
  private readonly maxEntries: number;
  private readonly entries: (TraceEntry | undefined)[];
  private head = 0;
  private count = 0;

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
  }

  get size(): number {
    return this.count;
  }
}
