import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { loadEnv } from './env';
import { assertRuntimeConfig } from './runtime-config';

loadEnv();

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
