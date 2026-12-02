import type { Role } from '@projx/shared';
import type { Request } from 'express';
export interface AuthUser { id: string; email: string; name: string; institutionId: string; institution: string; roles: Role[]; activeRole: Role }
export type AuthedRequest = Request & { user?: AuthUser; requestId?: string };
