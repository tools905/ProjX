import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { env } from '../env';
import { DB, type Db } from '../common/db';

/**
 * Loads the demo data on the hosted API (Render has no shell to run the seed): on boot, when demo sign-in is on and
 * the newest demo course (GA401, Prof. Divya Menon) is missing, the idempotent seed runs once in the background.
 */
@Injectable()
export class DemoSeedService implements OnApplicationBootstrap {
  private log = new Logger('DemoSeed');
  constructor(@Inject(DB) private db: Db) {}

  onApplicationBootstrap() {
    if (!env.DEMO_LOGIN_ENABLED || process.env.DEMO_SEED_ON_BOOT === 'false') return;
    void (async () => {
      if (await this.db.course.findFirst({ where: { code: 'GA401' } })) return;
      this.log.log('Demo data missing: running the seed');
      const { main } = await import('./seed');
      await main();
      this.log.log('Demo data loaded');
    })().catch((e) => this.log.error(`demo seed failed: ${(e as Error).message}`));
  }
}
