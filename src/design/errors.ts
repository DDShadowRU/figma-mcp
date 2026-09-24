import { PublicError } from '../errors.ts';

export class DesignTooLargeError extends PublicError {
  override name = 'DesignTooLargeError';

  constructor(nodeId: string, chars: number, maxChars: number) {
    super(
      `Структура ноды ${nodeId} не помещается в ответ даже без дочерних слоёв ` +
        `(${chars} символов при лимите ${maxChars}).`
    );
  }
}
