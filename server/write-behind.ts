import { tabNames, type Persistence, type Snapshot, type TabName } from './tables.ts';

interface Logger { error(details: object, message: string): void }

/** Batches changes so the Sheet sees at most one save every `minGapMs`. */
export class WriteBehind {
  private readonly dirty = new Set<TabName>();
  private timer: NodeJS.Timeout | null = null;
  private dueAt = Infinity;
  private lastSave = 0;
  private failures = 0;
  private running: Promise<void> | null = null;

  constructor(
    private readonly persistence: Persistence,
    private readonly snapshot: (tab: TabName) => Snapshot[TabName],
    private readonly log: Logger,
    private readonly minGapMs = 2_000,
  ) {}

  mark(tab: TabName, delayMs: number): void {
    this.dirty.add(tab);
    this.schedule(delayMs);
  }

  /** Saves everything outstanding. Throws if the last attempt fails. */
  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running?.catch(() => undefined);
    await this.saveNow();
  }

  private schedule(delayMs: number): void {
    const earliest = this.failures ? this.lastSave + Math.min(60_000, 2_000 * 2 ** this.failures) : this.lastSave + this.minGapMs;
    const at = Math.max(Date.now() + delayMs, earliest);
    if (this.timer && at >= this.dueAt) return;
    if (this.timer) clearTimeout(this.timer);
    this.dueAt = at;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.dueAt = Infinity;
      void this.run();
    }, Math.max(0, at - Date.now()));
  }

  private async run(): Promise<void> {
    if (this.running) await this.running.catch(() => undefined);
    this.running = this.saveNow();
    try {
      await this.running;
      this.failures = 0;
    } catch (error) {
      this.failures += 1;
      this.log.error({ err: error, failures: this.failures }, 'Saving to the Sheet failed; will retry');
      this.schedule(0);
    } finally {
      this.running = null;
    }
  }

  private async saveNow(): Promise<void> {
    const batch = tabNames.filter((tab) => this.dirty.has(tab));
    if (!batch.length) return;
    this.dirty.clear();
    this.lastSave = Date.now();
    try {
      await this.persistence.save(Object.fromEntries(batch.map((tab) => [tab, this.snapshot(tab)])));
    } catch (error) {
      for (const tab of batch) this.dirty.add(tab);
      throw error;
    }
  }
}
