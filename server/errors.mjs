export class RequestError extends Error {
  constructor(status, message = "") {
    super(message);
    this.status = status;
  }
}
export function check(test, message, status = 400) {
  if (!test) throw new RequestError(status, message);
}
