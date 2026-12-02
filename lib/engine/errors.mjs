export class CheckError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CheckError';
    this.code = code;
    this.status = status;
  }
}

export const unavailable = () => new CheckError('data_unavailable', 'Price data is unavailable. Please try again.', 503);
