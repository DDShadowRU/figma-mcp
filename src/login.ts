import { launchChrome } from './browser/browser-manager.ts';
import { PROFILE_DIR } from './config.ts';
import { formatError, log } from './logger.ts';

async function main(): Promise<void> {
  const browser = await launchChrome({ profileDir: PROFILE_DIR, headless: false }).catch(
    (error: unknown) => {
      throw new Error(
        `Не удалось запустить Chrome с профилем ${PROFILE_DIR}. Если демон figma-mcp запущен, останови его: профиль может использовать только один процесс.\n${formatError(error)}`
      );
    }
  );
  const disconnected = new Promise<void>((resolve) => browser.once('disconnected', resolve));

  const [page] = await browser.pages();
  await (page ?? (await browser.newPage())).goto('https://www.figma.com/login');
  log(`профиль: ${PROFILE_DIR}`);
  log('залогинься в Figma в открывшемся окне и закрой его');

  await disconnected;
  log('готово');
}

main().catch((error: unknown) => {
  log(formatError(error));
  process.exit(1);
});
