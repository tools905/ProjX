import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Action } from '@projx/shared';
import type { AuthedRequest } from './request-context';
export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
export const CAN = 'can';
/** @Can('grade.approve'): checked against the active role (packages/shared/permissions.ts). */
export const Can = (action: Action) => SetMetadata(CAN, action);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user);
