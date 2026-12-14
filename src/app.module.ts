import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { SerializeInterceptor } from './interceptor/serializeInterceptor';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ProductsModule } from './products/products.module';
import { ProductTypesModule } from './product-types/product-types.module';
import { CategoriesModule } from './categories/categories.module';
import { InventoryModule } from './inventory/inventory.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { throttlerConfig } from './config/throttler.config';
import { dataSourceConfig } from './database/data-source';
import { envSchema } from './config/env.schema';
import { AllExceptionFilter } from './common/filters/all-exceptions.filter';
import { OriginGuard } from './common/guards/origin.guard';
import { HealthModule } from './health/health.module';
import { InvitationsModule } from './invitations/invitations.module';
import { OnboardingModule } from './onboarding/onboarding.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envSchema,
    }),
    ThrottlerModule.forRoot(throttlerConfig),
    UsersModule,
    AuthModule,
    TypeOrmModule.forRoot(dataSourceConfig),
    ProductsModule,
    ProductTypesModule,
    CategoriesModule,
    InventoryModule,
    HealthModule,
    InvitationsModule,
    OnboardingModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // CSRF: writes from a browser page not in CORS_ORIGINS → 403 (runs before SessionGuard)
    { provide: APP_GUARD, useClass: OriginGuard },
    {
      provide: APP_INTERCEPTOR,
      useClass: SerializeInterceptor,
    },
    { provide: APP_FILTER, useClass: AllExceptionFilter },
  ],
})
export class AppModule {}
