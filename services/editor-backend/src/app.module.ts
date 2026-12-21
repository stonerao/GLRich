import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { TypeOrmModule } from '@nestjs/typeorm';
import * as crypto from 'crypto';
import { AIModule } from './ai/ai.module';
import { AIModelingModule } from './ai-modeling/module';
import { AgentModule } from './agent/agent.module';
import { ApiCompatModule } from './api-compat/api-compat.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { BugReportsModule } from './bug-reports/bug-reports.module';
import { CliModule } from './cli/module';
import { ComponentCombinationsModule } from './component-combinations/component-combinations.module';
import { CustomComponentsModule } from './custom-components/custom-components.module';
import { DataAccessModule } from './data-access/data-access.module';
import { DataModelModule } from './data-model/module';
import { createDatabaseOptions } from './database/database-options';
import { LocationSimulatorModule } from './location-simulator/location-simulator.module';
import { IndustrialBusinessModule } from './industrial-business/module';
import { LoggerMiddleware } from './logger/logger.middleware';
import { LoggerModule } from './logger/logger.module';
import { MapProxyModule } from './map-proxy/map-proxy.module';
import { MockDataModule } from './mock-data/mock-data.module';
import { ModelsModule } from './models/models.module';
import { OperationLogInterceptor } from './operation-logs/interceptors/operation-log.interceptor';
import { OperationLogsModule } from './operation-logs/operation-logs.module';
import { PermissionsModule } from './permissions/permissions.module';
import { ProjectCommunityModule } from './project-community/project-community.module';
import { ProjectPagesModule } from './project-pages/project-pages.module';
import { ProjectReleasesModule } from './project-releases/project-releases.module';
import { ProjectSharesModule } from './project-shares/project-shares.module';
import { ProjectTemplatesModule } from './project-templates/project-templates.module';
import { ProjectsModule } from './projects/projects.module';
import { PublicShareModule } from './public-share/public-share.module';
import { ResourcesModule } from './resources/resources.module';
import { RolesModule } from './roles/roles.module';
import { SeedModule } from './seed/seed.module';
import { ShareLinksModule } from './share-links/share-links.module';
import { UsersModule } from './users/users.module';
import { VideoModule } from './video/video.module';
import { WeatherModule } from './weather/weather.module';
import { loadApplicationEnvironment } from './config/runtime-env';
import { getW3DRuntimePaths } from './config/runtime-paths';

// 确保 crypto 在依赖的全局作用域中可用。
if (!globalThis.crypto) {
  globalThis.crypto = crypto as unknown as typeof globalThis.crypto;
}

// 先统一加载环境文件与 Docker secrets，再交由 Nest ConfigModule 读取。
loadApplicationEnvironment();

/**
 * 应用主模块：配置静态资源、数据库、认证和业务模块。
 */
@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: getW3DRuntimePaths().publicRoot,
      serveRoot: '/',
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: true,
    }),
    TypeOrmModule.forRootAsync({
      useFactory: () => createDatabaseOptions(),
    }),
    UsersModule,
    AuthModule,
    LoggerModule,
    ModelsModule,
    ResourcesModule,
    ProjectsModule,
    SeedModule,
    WeatherModule,
    AIModule,
    AIModelingModule,
    AgentModule,
    CustomComponentsModule,
    ComponentCombinationsModule,
    DataModelModule,
    ApiCompatModule,
    MockDataModule,
    DataAccessModule,
    ProjectPagesModule,
    ProjectReleasesModule,
    ProjectSharesModule,
    ShareLinksModule,
    PublicShareModule,
    ProjectTemplatesModule,
    ProjectCommunityModule,
    PermissionsModule,
    RolesModule,
    VideoModule,
    LocationSimulatorModule,
    IndustrialBusinessModule,
    MapProxyModule,
    BugReportsModule,
    OperationLogsModule,
    CliModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_INTERCEPTOR,
      useClass: OperationLogInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  /** 配置全局请求日志中间件。 */
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*');
  }
}
