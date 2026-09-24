export class PublicError extends Error {
  override name = 'PublicError';
  readonly details: string[];

  constructor(message: string, details: string[] = [], options?: ErrorOptions) {
    super(message, options);
    this.details = details;
  }
}

export class ItemError extends PublicError {
  override name = 'ItemError';
}
