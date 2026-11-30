import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadEnv } from './env';

loadEnv();

const PLACEHOLDER_SECRETS = new Set(['', 'change-me', 'change-me-to-a-long-random-string']);

export function assertRuntimeConfig(): void {
  if (process.env.NODE_ENV !== 'production') return;
  const secret = process.env.JWT_SECRET ?? '';
  if (PLACEHOLDER_SECRETS.has(secret)) {
    throw new Error('JWT_SECRET must be set to a unique value before running in production');
  }
}

async function bootstrap() {
  assertRuntimeConfig();
  const app = await NestFactory.create(AppModule);
  app.enableCors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:3000').split(','), credentials: false });
  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
}

if (require.main === module) {
  bootstrap().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
