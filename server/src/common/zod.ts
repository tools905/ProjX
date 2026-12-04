import { HttpStatus } from '@nestjs/common';
import type { ZodType, ZodTypeDef } from 'zod';
import { ApiException } from './errors';

/** Parse a request body with a shared zod schema; 400 VALIDATION with field errors. */
export function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, body: unknown): T {
  const r = schema.safeParse(body);
  if (r.success) return r.data;
  const first = r.error.issues[0];
  throw new ApiException('VALIDATION', first?.message ?? 'Check the highlighted fields.', HttpStatus.BAD_REQUEST, r.error.flatten());
}
