export class CheckError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'CheckError';
    this.code = code;
    this.status = status;
  }
}

export const unavailable = () => new CheckError('data_unavailable', 'Price data is unavailable. Please try again.', 503);
export const noApiKey = () => new CheckError('no_api_key', 'This server has no CoinGecko key. Try the examples, or use the live site.', 503);
