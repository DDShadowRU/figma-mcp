export interface PooledTab {
  close(): Promise<void>;
  onClose(listener: () => void): void;
}

export interface TabFactory<T extends PooledTab> {
  open(key: string, signal: AbortSignal): Promise<T>;
}

export interface TabPoolOptions<T extends PooledTab> {
  factory: TabFactory<T>;
  idleTtlMs: number;
  onEmpty: () => void;
}

export interface TabSnapshot<T> {
  key: string;
  tab: T | undefined;
  openedAt: number;
  lastAccessAt: number;
  expiresAt: number | null;
  activeCalls: number;
}

export class TabClosedError extends Error {
  override name = 'TabClosedError';

  constructor(key: string) {
    super(`Вкладка ${key} закрыта`);
  }
}

interface Entry<T> {
  readonly key: string;
  readonly ready: Promise<T>;
  readonly abort: AbortController;
  readonly openedAt: number;
  tab?: T;
  activeCalls: number;
  lastAccessAt: number;
  idleTimer?: ReturnType<typeof setTimeout>;
}

export class TabPool<T extends PooledTab> {
  readonly #factory: TabFactory<T>;
  readonly #idleTtlMs: number;
  readonly #onEmpty: () => void;
  readonly #entries = new Map<string, Entry<T>>();

  constructor({ factory, idleTtlMs, onEmpty }: TabPoolOptions<T>) {
    this.#factory = factory;
    this.#idleTtlMs = idleTtlMs;
    this.#onEmpty = onEmpty;
  }

  get size(): number {
    return this.#entries.size;
  }

  async use<R>(key: string, fn: (tab: T) => R | Promise<R>): Promise<R> {
    const entry = this.#entries.get(key) ?? this.#open(key);
    this.#acquire(entry);
    try {
      return await fn(await entry.ready);
    } finally {
      this.#release(entry);
    }
  }

  peek(key: string): T | undefined {
    return this.#entries.get(key)?.tab;
  }

  snapshot(key: string): TabSnapshot<T> | undefined {
    const entry = this.#entries.get(key);

    return entry && this.#snapshot(entry);
  }

  list(): TabSnapshot<T>[] {
    return [...this.#entries.values()].map((entry) => this.#snapshot(entry));
  }

  async close(key: string): Promise<boolean> {
    const entry = this.#entries.get(key);
    if (!entry) {
      return false;
    }
    await this.#closeEntry(entry);

    return true;
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.#entries.values()].map((entry) => this.#closeEntry(entry)));
  }

  #open(key: string): Entry<T> {
    const abort = new AbortController();
    const now = Date.now();
    const entry: Entry<T> = {
      key,
      abort,
      openedAt: now,
      lastAccessAt: now,
      activeCalls: 0,
      ready: this.#factory.open(key, abort.signal).then(
        (tab) => {
          if (!this.#isCurrent(entry)) {
            void tab.close();
            throw new TabClosedError(key);
          }
          entry.tab = tab;
          tab.onClose(() => this.#forget(entry));

          return tab;
        },
        (error: unknown) => {
          this.#forget(entry);
          throw error;
        }
      ),
    };
    entry.ready.catch(() => {});
    this.#entries.set(key, entry);

    return entry;
  }

  #acquire(entry: Entry<T>): void {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = undefined;
    entry.activeCalls++;
    entry.lastAccessAt = Date.now();
  }

  #release(entry: Entry<T>): void {
    entry.activeCalls--;
    entry.lastAccessAt = Date.now();
    if (entry.activeCalls === 0 && this.#isCurrent(entry)) {
      entry.idleTimer = setTimeout(() => void this.#closeEntry(entry), this.#idleTtlMs);
      entry.idleTimer.unref();
    }
  }

  async #closeEntry(entry: Entry<T>): Promise<void> {
    if (!this.#remove(entry)) {
      return;
    }
    entry.abort.abort(new TabClosedError(entry.key));
    await entry.tab?.close();
    this.#notifyIfEmpty();
  }

  #forget(entry: Entry<T>): void {
    if (this.#remove(entry)) {
      this.#notifyIfEmpty();
    }
  }

  #remove(entry: Entry<T>): boolean {
    if (!this.#isCurrent(entry)) {
      return false;
    }
    clearTimeout(entry.idleTimer);
    this.#entries.delete(entry.key);

    return true;
  }

  #isCurrent(entry: Entry<T>): boolean {
    return this.#entries.get(entry.key) === entry;
  }

  #notifyIfEmpty(): void {
    if (this.#entries.size === 0) {
      this.#onEmpty();
    }
  }

  #snapshot(entry: Entry<T>): TabSnapshot<T> {
    const idle = entry.tab !== undefined && entry.activeCalls === 0;

    return {
      key: entry.key,
      tab: entry.tab,
      openedAt: entry.openedAt,
      lastAccessAt: entry.lastAccessAt,
      expiresAt: idle ? entry.lastAccessAt + this.#idleTtlMs : null,
      activeCalls: entry.activeCalls,
    };
  }
}
