import type { ErrorCode } from '@ludo/protocol';

/** A request that was refused. The code is sent to the client. */
export class RequestError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode) {
    super(code);
    this.name = 'RequestError';
    this.code = code;
  }
}
