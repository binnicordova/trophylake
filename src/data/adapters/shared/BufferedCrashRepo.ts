import type { CrashRepo } from '../../CrashRepo';
import type { AnalyticsParams } from '../../types';
import { LogBuffer } from './LogBuffer';

const BREADCRUMBS = 20;

/** Console + on-device buffer. Expo Go gets only this; store builds wrap it in FirebaseCrashRepo. */
export class BufferedCrashRepo implements CrashRepo {
  private readonly buffer = new LogBuffer(100);
  private breadcrumbs: string[] = [];

  constructor(private readonly options: { console?: boolean } = {}) {}

  recordError(error: unknown, context?: AnalyticsParams): void {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    this.buffer.push({
      at: Date.now(),
      name: 'error',
      params: { message, ...context, breadcrumbs: this.breadcrumbs.join(' | ') },
    });
    if (this.options.console) console.warn('[crash]', message, context ?? {});
  }

  log(message: string): void {
    this.breadcrumbs.push(message);
    if (this.breadcrumbs.length > BREADCRUMBS) this.breadcrumbs.shift();
  }

  recent() {
    return this.buffer.recent();
  }

  clear(): void {
    this.buffer.clear();
    this.breadcrumbs = [];
  }
}
