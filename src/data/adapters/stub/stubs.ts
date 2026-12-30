// In-memory adapters for Jest and Maestro runs. No native modules, no network, no disk.
import type { PlayerRepo } from '../../PlayerRepo';
import type { ShareRepo, ShareResult, ShareSurface } from '../../ShareRepo';

export class MemoryPlayerRepo implements PlayerRepo {
  readonly data = new Map<string, string>();

  async load(key: string) {
    return this.data.get(key) ?? null;
  }

  async save(key: string, value: string) {
    this.data.set(key, value);
  }

  async remove(key: string) {
    this.data.delete(key);
  }
}

/** Records shares instead of opening a sheet, so Maestro flows never leave the app. */
export class StubShareRepo implements ShareRepo {
  readonly shared: { kind: 'image' | 'text' | 'copy'; payload: string; surface: ShareSurface }[] = [];

  async isAvailable() {
    return true;
  }

  async shareImage(fileUri: string, surface: ShareSurface): Promise<ShareResult> {
    this.shared.push({ kind: 'image', payload: fileUri, surface });
    return { completed: true };
  }

  async shareText(text: string, surface: ShareSurface): Promise<ShareResult> {
    this.shared.push({ kind: 'text', payload: text, surface });
    return { completed: true };
  }

  async copyText(text: string, surface: ShareSurface): Promise<boolean> {
    this.shared.push({ kind: 'copy', payload: text, surface });
    return true;
  }

  async captureView(_view: unknown, size: { width: number; height: number }): Promise<string> {
    return `stub://card-${size.width}x${size.height}.png`;
  }
}
