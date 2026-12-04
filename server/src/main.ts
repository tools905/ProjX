import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { env } from './env';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks(); // release the port on SIGTERM so dev restarts don't hit EADDRINUSE
  app.use(helmet());
  app.enableCors({ origin: env.WEB_ORIGIN.split(','), credentials: true, allowedHeaders: ['Authorization', 'Content-Type', 'X-Active-Role', 'X-Request-Id'] });
  await app.listen(env.API_PORT);
  console.log(`ProjX API on http://localhost:${env.API_PORT}`);
}
bootstrap();
