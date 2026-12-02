import { CallHandler, ExecutionContext, HttpException, Inject, Injectable, NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { catchError, tap, throwError, type Observable } from 'rxjs';
import { DB, type Db } from '../common/db';
import type { AuthedRequest } from '../auth/request-context';

/** Writes audit_log for every non-GET request. Denied (403) requests are written by AllExceptionsFilter. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(@Inject(DB) private db: Db) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    req.requestId = (req.headers['x-request-id'] as string) || randomUUID();
    const roleAtRequest = req.user?.activeRole ?? null; // before the handler can change it
    const write = (status: number, after?: unknown) =>
      this.db.auditLog.create({ data: {
        actorId: req.user?.id ?? null,
        activeRole: roleAtRequest,
        action: `${req.method} ${req.route?.path ?? req.path}`,
        entityType: ctx.getClass().name.replace(/Controller$/, '').toLowerCase(),
        entityId: (req.params?.id as string) ?? null,
        statusCode: String(status),
        after: after == null ? undefined : (JSON.parse(JSON.stringify(after)) as object),
        ip: req.ip ?? null,
        userAgent: req.headers['user-agent'] ?? null,
        requestId: req.requestId,
      } }).catch(() => undefined);
    if (req.method === 'GET') return next.handle();
    return next.handle().pipe(
      tap((body) => void write(200, body)),
      catchError((err) => {
        const status = err instanceof HttpException ? err.getStatus() : 500;
        if (status !== 403) void write(status);
        return throwError(() => err);
      }),
    );
  }
}
