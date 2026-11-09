import { ItemError, PublicError } from '../errors.ts';

export class FigmaAuthError extends PublicError {
  override name = 'FigmaAuthError';

  constructor(details: string[]) {
    super(`Сессия Figma не залогинена, попроси пользователя выполнить авторизацию.`, details);
  }
}

export class FigmaFileRedirectError extends PublicError {
  override name = 'FigmaFileRedirectError';

  constructor(details: string[]) {
    super('Попроси пользователя повторно войти в Figma.', details);
  }
}

export class FigmaReadOnlyError extends PublicError {
  override name = 'FigmaReadOnlyError';

  constructor(fileKey: string) {
    super(`Для работы с файлом ${fileKey} нужен доступ к редактированию.`);
  }
}

export class FigmaFileUnavailableError extends PublicError {
  override name = 'FigmaFileUnavailableError';

  constructor(fileKey: string, details: string[]) {
    super(
      `Файл ${fileKey} недоступен: он не существует, к нему нет доступа или сессия Figma не залогинена.`,
      details
    );
  }
}

export class FigmaNodeNotFoundError extends ItemError {
  override name = 'FigmaNodeNotFoundError';

  constructor(fileKey: string, nodeId: string) {
    super(`Нода ${nodeId} не найдена в файле ${fileKey}.`);
  }
}

export type NotRenderableReason = 'not-exportable' | 'hidden' | 'empty';

const NOT_RENDERABLE_MESSAGES: Record<NotRenderableReason, (nodeId: string) => string> = {
  'not-exportable': (nodeId) => `Ноду ${nodeId} нельзя отрендерить, укажи страницу или слой.`,
  hidden: (nodeId) =>
    `Нода ${nodeId} скрыта или лежит внутри скрытого слоя, отрендерить её нельзя.`,
  empty: (nodeId) => `У ноды ${nodeId} нет видимого содержимого.`,
};

export class FigmaNodeNotRenderableError extends ItemError {
  override name = 'FigmaNodeNotRenderableError';

  constructor(nodeId: string, reason: NotRenderableReason) {
    super(NOT_RENDERABLE_MESSAGES[reason](nodeId));
  }
}

export type DesignUnavailableReason = Exclude<NotRenderableReason, 'empty'>;

const DESIGN_UNAVAILABLE_MESSAGES: Record<DesignUnavailableReason, (nodeId: string) => string> = {
  'not-exportable': (nodeId) => `Для ноды ${nodeId} структура недоступна, укажи страницу или слой.`,
  hidden: (nodeId) => `Нода ${nodeId} скрыта, в макете её не видно.`,
};

export class FigmaDesignUnavailableError extends ItemError {
  override name = 'FigmaDesignUnavailableError';

  constructor(nodeId: string, reason: DesignUnavailableReason) {
    super(DESIGN_UNAVAILABLE_MESSAGES[reason](nodeId));
  }
}

export class FigmaNodeExportError extends ItemError {
  override name = 'FigmaNodeExportError';

  constructor(nodeId: string, details: string[] = [], options?: ErrorOptions) {
    super(`Не удалось экспортировать ноду ${nodeId}.`, details, options);
  }
}

export class FigmaImageNotFoundError extends ItemError {
  override name = 'FigmaImageNotFoundError';

  constructor(fileKey: string, imageRef: string) {
    super(`Картинка ${imageRef} не найдена в файле ${fileKey}.`);
  }
}

export class FigmaImageFormatError extends ItemError {
  override name = 'FigmaImageFormatError';

  constructor(imageRef: string) {
    super(
      `Картинка ${imageRef} хранится в неподдерживаемом формате, выгрузи ноду через download_asset.`
    );
  }
}

export class FigmaLoadError extends PublicError {
  override name = 'FigmaLoadError';

  constructor(fileKey: string, details: string[], options?: ErrorOptions) {
    super(`Не удалось загрузить файл ${fileKey}, попробуй ещё раз.`, details, options);
  }
}
