import { PublicError } from '../errors.ts';

export class FigmaAuthError extends PublicError {
  override name = 'FigmaAuthError';

  constructor(details: string[]) {
    super(`Сессия Figma не залогинена, попроси пользователя выполнить авторизацию.`, details);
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

export class FigmaLoadError extends PublicError {
  override name = 'FigmaLoadError';

  constructor(fileKey: string, details: string[], options?: ErrorOptions) {
    super(`Не удалось загрузить файл ${fileKey}, попробуй ещё раз.`, details, options);
  }
}
