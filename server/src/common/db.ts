import { PrismaClient } from '@prisma/client';
export const DB = Symbol('DB');
export type Db = PrismaClient;
export const dbProvider = { provide: DB, useFactory: (): Db => new PrismaClient() };
