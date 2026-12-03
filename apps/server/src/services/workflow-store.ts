import crypto from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  type SavedWorkflow,
  SavedWorkflowSchema,
  type WorkflowUpsertInput,
} from '@antigravity-bridge/protocol';

export class WorkflowStore {
  private readonly workflows = new Map<string, SavedWorkflow>();
  private readonly filePath?: string;
  private cachedList: SavedWorkflow[] | null = null;
  private dirEnsured = false;

  private readonly onLoadError?: (err: unknown) => void;

  constructor(filePath?: string, onLoadError?: (err: unknown) => void) {
    const trimmed = filePath?.trim();
    this.filePath = trimmed && trimmed.length > 0 ? trimmed : undefined;
    this.onLoadError = onLoadError;
    this.loadFromDisk();
  }

  private getSortedWorkflows(): readonly SavedWorkflow[] {
    if (this.cachedList === null) {
      this.cachedList = Array.from(this.workflows.values()).sort(
        (a, b) => b.updatedAt - a.updatedAt,
      );
    }
    return this.cachedList;
  }

  list(): SavedWorkflow[] {
    return this.getSortedWorkflows().slice();
  }

  get(id: string): SavedWorkflow | undefined {
    return this.workflows.get(id);
  }

  save(input: WorkflowUpsertInput): { workflow: SavedWorkflow; created: boolean } {
    const now = Date.now();
    const id = input.id?.trim() || `wf-${crypto.randomUUID()}`;
    const existing = this.workflows.get(id);

    const workflow: SavedWorkflow = {
      id,
      name: input.name,
      ...(input.description !== undefined ? { description: input.description } : {}),
      steps: input.steps,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };

    this.workflows.set(id, workflow);
    this.cachedList = null;
    this.persistToDisk();
    return { workflow, created: !existing };
  }

  delete(id: string): boolean {
    const removed = this.workflows.delete(id);
    if (removed) {
      this.cachedList = null;
      this.persistToDisk();
    }
    return removed;
  }

  clear(): void {
    this.workflows.clear();
    this.cachedList = null;
    this.persistToDisk();
  }

  get size(): number {
    return this.workflows.size;
  }

  private loadFromDisk(): void {
    if (!this.filePath || !existsSync(this.filePath)) {
      return;
    }

    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsedJson: unknown = JSON.parse(raw);
      if (Array.isArray(parsedJson)) {
        for (const item of parsedJson) {
          const parsed = SavedWorkflowSchema.safeParse(item);
          if (parsed.success) {
            this.workflows.set(parsed.data.id, parsed.data);
          }
        }
        this.cachedList = null;
      }
    } catch (err) {
      this.onLoadError?.(err);
    }
  }

  private persistToDisk(): void {
    if (!this.filePath) {
      return;
    }

    if (!this.dirEnsured) {
      mkdirSync(dirname(this.filePath), { recursive: true });
      this.dirEnsured = true;
    }
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    try {
      writeFileSync(tmpPath, JSON.stringify(this.getSortedWorkflows(), null, 2), 'utf8');
      renameSync(tmpPath, this.filePath);
    } catch (err) {
      rmSync(tmpPath, { force: true });
      throw err;
    }
  }
}
