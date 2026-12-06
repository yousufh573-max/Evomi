export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function badRequest(message: string, code = "INVALID_INPUT") { return new HttpError(400, code, message); }
export function forbidden() { return new HttpError(403, "FORBIDDEN", "Administrator access required."); }
