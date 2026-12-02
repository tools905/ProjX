import { Global, Module } from '@nestjs/common';
import { dbProvider, DB } from './db';

/** One PrismaClient for the whole app. */
@Global()
@Module({ providers: [dbProvider], exports: [DB] })
export class DbModule {}
