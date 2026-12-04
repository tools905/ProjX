import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Inject, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthedRequest } from '../auth/request-context';
import { DB, type Db } from './db';

/**
 * Every error leaves the API as { code, message, details? } (docs/build/README.md).
 * 403s are audited here (with denied=true), because guards run before interceptors.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private log = new Logger('Error');
  constructor(@Inject(DB) private db: Db) {}

  catch(err: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<AuthedRequest>();
    let status = 500;
    let body: Record<string, unknown> = { code: 'INTERNAL', message: 'Something went wrong.' };
    if (err instanceof HttpException) {
      status = err.getStatus();
      const r = err.getResponse();
      if (typeof r === 'object' && r && 'code' in r) body = r as Record<string, unknown>;
      else {
        const code = status === 404 ? 'NOT_FOUND' : status === 403 ? 'FORBIDDEN' : status === 401 ? 'UNAUTHENTICATED' : status === 429 ? 'RATE_LIMITED' : 'VALIDATION';
        body = { code, message: err.message };
      }
    } else this.log.error(err);

    if (status === 403 && req.user) {
      void this.db.auditLog.create({ data: {
        actorId: req.user.id, activeRole: req.user.activeRole,
        action: `${req.method} ${req.route?.path ?? req.path}`, denied: true, statusCode: '403',
        ip: req.ip ?? null, userAgent: req.headers['user-agent'] ?? null, requestId: req.requestId ?? null,
      } }).catch(() => undefined);
    }
    res.status(status).json(body);
  }
}
