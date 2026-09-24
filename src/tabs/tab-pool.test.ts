import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TabClosedError, TabPool, type PooledTab, type TabFactory } from './tab-pool.ts';

const TTL = 1000;

class FakeTab implements PooledTab {
  closed = false;
  readonly #listeners: (() => void)[] = [];

  async close(): Promise<void> {
    this.closed = true;
  }

  onClose(listener: () => void): void {
    this.#listeners.push(listener);
  }

  crash(): void {
    this.#listeners.forEach((listener) => listener());
  }
}

class FakeFactory implements TabFactory<FakeTab> {
  readonly tabs: FakeTab[] = [];
  next?: () => Promise<FakeTab>;

  open = vi.fn(async (_key: string, _signal: AbortSignal) => {
    const tab = this.next ? await this.next() : new FakeTab();
    this.tabs.push(tab);
    return tab;
  });
}

function setup() {
  const factory = new FakeFactory();
  const onEmpty = vi.fn();
  const pool = new TabPool({ factory, idleTtlMs: TTL, onEmpty });
  return { factory, onEmpty, pool };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('открытие', () => {
  test('параллельные вызовы с одним ключом открывают вкладку один раз', async () => {
    const { factory, pool } = setup();

    const [first, second] = await Promise.all([
      pool.use('a', (tab) => tab),
      pool.use('a', (tab) => tab),
    ]);

    expect(factory.open).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
  });

  test('после ошибки открытия запись удаляется и следующий вызов открывает заново', async () => {
    const { factory, onEmpty, pool } = setup();
    factory.next = () => Promise.reject(new Error('load failed'));

    await expect(pool.use('a', () => {})).rejects.toThrow('load failed');
    expect(pool.size).toBe(0);
    expect(onEmpty).toHaveBeenCalledTimes(1);

    factory.next = undefined;
    await pool.use('a', () => {});
    expect(factory.open).toHaveBeenCalledTimes(2);
  });
});

describe('idle TTL', () => {
  test('вкладка закрывается через idleTtlMs после последнего вызова', async () => {
    const { factory, onEmpty, pool } = setup();
    await pool.use('a', () => {});
    const [tab] = factory.tabs;

    await vi.advanceTimersByTimeAsync(TTL - 1);
    expect(tab?.closed).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(tab?.closed).toBe(true);
    expect(pool.size).toBe(0);
    expect(onEmpty).toHaveBeenCalledTimes(1);
  });

  test('новый вызов в простое отменяет таймер', async () => {
    const { factory, pool } = setup();
    await pool.use('a', () => {});
    await vi.advanceTimersByTimeAsync(TTL - 1);

    await pool.use('a', () => {});
    await vi.advanceTimersByTimeAsync(TTL - 1);

    expect(factory.tabs[0]?.closed).toBe(false);
    expect(factory.open).toHaveBeenCalledTimes(1);
  });

  test('долгий вызов не закрывается по TTL', async () => {
    const { factory, pool } = setup();
    const { promise: work, resolve: finish } = Promise.withResolvers<void>();
    const call = pool.use('a', () => work);

    await vi.advanceTimersByTimeAsync(TTL * 3);
    expect(factory.tabs[0]?.closed).toBe(false);

    finish();
    await call;
    await vi.advanceTimersByTimeAsync(TTL);
    expect(factory.tabs[0]?.closed).toBe(true);
  });
});

describe('закрытие', () => {
  test('close во время загрузки отменяет открытие и закрывает опоздавшую вкладку', async () => {
    const { factory, pool } = setup();
    const { promise: loaded, resolve: finishLoading } = Promise.withResolvers<FakeTab>();
    factory.next = () => loaded;
    const call = pool.use('a', () => {});
    await vi.advanceTimersByTimeAsync(0);

    expect(await pool.close('a')).toBe(true);
    const signal = factory.open.mock.calls[0]?.[1];
    expect(signal?.aborted).toBe(true);
    expect(signal?.reason).toBeInstanceOf(TabClosedError);

    const late = new FakeTab();
    finishLoading(late);
    await expect(call).rejects.toBeInstanceOf(TabClosedError);
    expect(late.closed).toBe(true);
  });

  test('закрытая снаружи вкладка убирается из пула', async () => {
    const { factory, onEmpty, pool } = setup();
    await pool.use('a', () => {});

    factory.tabs[0]?.crash();

    expect(pool.size).toBe(0);
    expect(onEmpty).toHaveBeenCalledTimes(1);
    await pool.use('a', () => {});
    expect(factory.open).toHaveBeenCalledTimes(2);
  });

  test('closeAll закрывает все вкладки и сообщает о пустом пуле', async () => {
    const { factory, onEmpty, pool } = setup();
    await pool.use('a', () => {});
    await pool.use('b', () => {});

    await pool.closeAll();

    expect(factory.tabs.every((tab) => tab.closed)).toBe(true);
    expect(pool.size).toBe(0);
    expect(onEmpty).toHaveBeenCalled();
  });
});
