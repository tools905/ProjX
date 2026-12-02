import { z } from 'zod';
import { ROLES } from './roles';

export const roleSchema = z.enum(ROLES);

export const meSchema = z.object({
  user: z.object({ id: z.string(), email: z.string(), name: z.string(), institution: z.string() }),
  roles: z.array(roleSchema),
  activeRole: roleSchema,
});
export type Me = z.infer<typeof meSchema>;

export const setActiveRoleSchema = z.object({ role: roleSchema });

export const outboxMailSchema = z.object({
  id: z.string(),
  to: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string().nullable(),
  kind: z.string(),
  createdAt: z.string(),
});
export type OutboxMail = z.infer<typeof outboxMailSchema>;
