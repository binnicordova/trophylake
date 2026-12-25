import type { BufferedEntry } from '../../types';

/** Fixed-size, newest-first log buffer. Backs the analytics and crash debug viewer. */
export class LogBuffer {
  private entries: BufferedEntry[] = [];

  constructor(private readonly capacity = 200) {}

  push(entry: BufferedEntry): void {
    this.entries.unshift(entry);
    if (this.entries.length > this.capacity) this.entries.length = this.capacity;
  }

  recent(): readonly BufferedEntry[] {
    return this.entries;
  }

  clear(): void {
    this.entries = [];
  }
}
