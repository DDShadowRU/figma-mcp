import { launch, type Browser, type Page } from 'puppeteer-core';

export interface ChromeOptions {
  profileDir: string;
  headless: boolean;
  gpu?: boolean;
}

export function launchChrome({ profileDir, headless, gpu }: ChromeOptions): Promise<Browser> {
  return launch({
    channel: 'chrome',
    userDataDir: profileDir,
    headless,
    defaultViewport: headless ? { width: 1600, height: 900 } : null,
    // Без WebGL Figma не открывает редактор и уводит на список файлов. Chrome больше
    // не переходит на программный SwiftShader сам, без этого флага WebGL пропадает
    // и без --enable-gpu, и с ним, если GPU не поднялся.
    args: [
      '--password-store=basic',
      '--enable-unsafe-swiftshader',
      ...(gpu ? ['--enable-gpu'] : []),
    ],
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  });
}

export class Chrome {
  readonly #options: ChromeOptions;
  #browser?: Promise<Browser>;
  #closing: Promise<void> = Promise.resolve();
  #userAgent?: string;

  constructor(options: ChromeOptions) {
    this.#options = options;
  }

  get isRunning(): boolean {
    return this.#browser !== undefined;
  }

  #getBrowser(): Promise<Browser> {
    if (!this.#browser) {
      const browser = this.#launch();
      this.#browser = browser;

      const forget = () => {
        if (this.#browser === browser) {
          this.#browser = undefined;
        }
      };
      browser.then((instance) => instance.once('disconnected', forget), forget);
    }

    return this.#browser;
  }

  async newPage(): Promise<Page> {
    const browser = await this.#getBrowser();
    // Фоновые вкладки headless Chrome скрыты и не получают кадров рендера,
    // а exportAsync в Figma ждёт кадр. Каждая страница в своём окне остаётся видимой.
    const page = await browser.newPage({ type: 'window' });
    // CloudFront Figma отвечает 403 на любой запрос с HeadlessChrome в User-Agent.
    this.#userAgent ??= (await browser.userAgent()).replace('HeadlessChrome', 'Chrome');
    await page.setUserAgent({ userAgent: this.#userAgent });

    return page;
  }

  close(): Promise<void> {
    const browser = this.#browser;
    if (browser) {
      this.#browser = undefined;
      this.#closing = browser.then(
        (instance) => instance.close(),
        () => undefined
      );
    }

    return this.#closing;
  }

  async #launch(): Promise<Browser> {
    await this.#closing;
    return launchChrome(this.#options);
  }
}
