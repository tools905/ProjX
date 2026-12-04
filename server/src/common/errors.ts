import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode } from '@projx/shared';
export class ApiException extends HttpException {
  constructor(code: ErrorCode, message: string, status: HttpStatus, details?: unknown) {
    super({ code, message, details }, status);
  }
}
export const forbidden = (m = 'You do not have permission to do this.') => new ApiException('FORBIDDEN', m, HttpStatus.FORBIDDEN);
export const unauthenticated = (m = 'Please sign in.') => new ApiException('UNAUTHENTICATED', m, HttpStatus.UNAUTHORIZED);
