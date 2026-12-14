import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { NestExpressApplication } from '@nestjs/platform-express';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './auth/better-auth';

async function bootstrap() {
  // 1 . bodyParser : false -> nest must not read req bodies yet(Better auth will read its own)
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  app.set('trust proxy', 1); // behind 1 load balancer: req.ip = real client IP
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  const configService = app.get(ConfigService);
  // 2. Security first, so auth routes get them too
  const port = configService.get<number>('PORT') || 3000;
  app.use(helmet());
  const corsOrigins = (configService.get<string>('CORS_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: corsOrigins, // exact origins only (never '*': browsers refuse '*' + credentials)
    credentials: true, // lets the browser send/receive the session cookie (fetch credentials: 'include')
  });
  // 3. Better Auth handles everything under /api/auth/* (raw body, unread)
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.all('/api/auth/*splat', toNodeHandler(auth));
  // 4. Now turn body parsing back on for our own controllers
  app.useBodyParser('json');
  app.useBodyParser('urlencoded', { extended: true });
  await app.listen(port);
}
void bootstrap(); // `void` = "not awaiting this on purpose" (top-level start-up)
