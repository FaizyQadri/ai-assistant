export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = what => new AppError(404, 'not_found', `${what} not found.`);
