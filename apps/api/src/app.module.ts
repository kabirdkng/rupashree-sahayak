import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ApplicationsController } from './applications/applications.controller';
import { ApplicationsService } from './applications/applications.service';
import { WorkflowService } from './applications/workflow.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { LoginThrottleService } from './auth/login-throttle.service';
import { DbService } from './db/db.service';
import { HealthController } from './health.controller';
import { ApiExceptionFilter } from './http-exception.filter';
import { NoStoreInterceptor, NoStoreMiddleware } from './http/no-store.interceptor';
import { RequestLogMiddleware } from './http/request-log.middleware';
import { MetricsController } from './metrics/metrics.controller';
import { MetricsService } from './metrics/metrics.service';
import { SuggestionsController } from './suggestions/suggestions.controller';
import { SuggestionsService } from './suggestions/suggestions.service';

@Module({
  controllers: [
    AuthController,
    ApplicationsController,
    SuggestionsController,
    MetricsController,
    HealthController,
  ],
  providers: [
    DbService,
    AuthService,
    { provide: LoginThrottleService, useFactory: () => new LoginThrottleService() },
    ApplicationsService,
    WorkflowService,
    SuggestionsService,
    MetricsService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: NoStoreInterceptor },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestLogMiddleware, NoStoreMiddleware).forRoutes('*');
  }
}
