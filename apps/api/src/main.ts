import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DbService } from './db/db.service';
import { loadEnv } from './env';
import { allowedWebOrigins, assertRuntimeConfig } from './runtime-config';

loadEnv();

async function bootstrap() {
  assertRuntimeConfig();
  const app = await NestFactory.create(AppModule);
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  // Close the Postgres pools and the suggestions worker/queue on SIGTERM/SIGINT.
  app.enableShutdownHooks();
  // The API runs behind one hosting proxy (Render/Railway/Fly/Vercel). Trust exactly one
  // hop so req.ip is the client, not the proxy address.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);
  await app.get(DbService).assertRlsBoundary();
  app.enableCors({
    origin: allowedWebOrigins(),
    credentials: true,
  });
  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
}

if (require.main === module) {
  bootstrap().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
