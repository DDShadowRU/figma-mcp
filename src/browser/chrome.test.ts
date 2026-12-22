import { EventEmitter } from 'node:events';
import { setImmediate as tick } from 'node:timers/promises';
import { launch, type Browser } from 'puppeteer-core';
import { expect, test, vi } from 'vitest';
import { Chrome } from './chrome.ts';

vi.mock('puppeteer-core', () => ({ launch: vi.fn() }));

class FakeBrowser extends EventEmitter {
  readonly child = Object.assign(new EventEmitter(), { kill: vi.fn(() => true) });
  process = () => this.child;
  userAgent = async () => 'HeadlessChrome';
  newPage = async () => ({ setUserAgent: async () => {} });
  close = async () => {};
}

test('после обрыва соединения новый браузер ждёт завершения старого процесса', async () => {
  const lost = new FakeBrowser();
  vi.mocked(launch)
    .mockResolvedValueOnce(lost as unknown as Browser)
    .mockResolvedValueOnce(new FakeBrowser() as unknown as Browser);
  const chrome = new Chrome({ profileDir: '/profile', headless: true });
  await chrome.newPage();

  lost.emit('disconnected');
  const page = chrome.newPage();
  await tick();

  expect(lost.child.kill).toHaveBeenCalledWith('SIGTERM');
  expect(launch).toHaveBeenCalledTimes(1);

  lost.child.emit('exit', 0, null);
  await page;

  expect(launch).toHaveBeenCalledTimes(2);
});
