export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 413 | 422 | 429 | 503,
  ) {
    super(message);
    this.name = "AppError";
  }
}
