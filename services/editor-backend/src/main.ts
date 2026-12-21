import 'reflect-metadata';
import express from 'express';
import type { Server } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { LoggerService } from './logger/logger.service';
import { ApiCompatRemoteControlChannelService } from './api-compat/services/api-compat-remote-control-channel.service';
import { MockDataMqttService } from './mock-data/mock-data-mqtt.service';
import { MockDataWsService } from './mock-data/mock-data-ws.service';
import { LocationSimulatorWsService } from './location-simulator/location-simulator-ws.service';

function registerProcessErrorHandlers(loggerService: LoggerService) {
  const processDetails = () => ({
    pid: process.pid,
    cwd: process.cwd(),
    node: process.version,
    platform: process.platform,
  });

  process.on('unhandledRejection', (reason) => {
    loggerService.logError(
      reason,
      'process.unhandledRejection',
      processDetails(),
    );
  });

  process.on('uncaughtException', (error) => {
    loggerService.logError(
      error,
      'process.uncaughtException',
      processDetails(),
    );
    process.exit(1);
  });

  process.on('warning', (warning) => {
    loggerService.logError(warning, 'process.warning', processDetails());
  });
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks(['SIGTERM', 'SIGINT']);
  const bodyLimit = process.env.APP_BODY_LIMIT ?? '20mb';
  const requestTimeout = Number(process.env.APP_REQUEST_TIMEOUT_MS ?? 600000);
  if (!Number.isSafeInteger(requestTimeout) || requestTimeout <= 0)
    throw new Error('APP_REQUEST_TIMEOUT_MS 必须是正整数');
  (app.getHttpServer() as Server).requestTimeout = requestTimeout;

  app.use(
    ['/api/datamodel/validateSql', '/api/datamodel/parseSqlFields', '/w3d-api/datamodel/validateSql', '/w3d-api/datamodel/parseSqlFields'],
    express.text({ type: ['application/json', 'text/plain', 'application/sql'], limit: bodyLimit }),
  );
  app.use(express.json({ limit: bodyLimit }));
  app.use(express.urlencoded({ extended: true, limit: bodyLimit }));

  // 获取日志服务
  const loggerService = app.get(LoggerService);
  registerProcessErrorHandlers(loggerService);

  // 配置全局验证管道
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: false, // 不移除未定义的属性
      forbidNonWhitelisted: false, // 不检查额外属性
    }),
  );

  // 配置全局异常过滤器
  app.useGlobalFilters(new HttpExceptionFilter(loggerService));

  // 启用 CORS
  app.enableCors();

  // 临时禁用 Swagger 以排查问题
  /*
  // 配置 Swagger 文档
  const config = new DocumentBuilder()
    .setTitle('编辑器后端服务 API')
    .setDescription('编辑器应用的后端 API 文档，包含用户认证、注册、登录、模型管理等功能')
    .setVersion('1.0')
    .addTag('认证', '用户认证相关接口')
    .addTag('用户', '用户管理相关接口')
    .addTag('模型', '3D 模型管理和查询接口')
    .addTag('资源', '项目资源文件上传和管理接口')
    .addTag('应用', '应用状态相关接口')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        name: 'JWT',
        description: '输入 JWT 令牌',
        in: 'header',
      },
      'JWT-auth', // 这个名称将在控制器中使用
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api-docs', app, document, {
    customSiteTitle: '编辑器后端 API 文档',
    customfavIcon: 'https://nestjs.com/img/logo-small.svg',
    customCss: '.swagger-ui .topbar { display: none }',
  });
  */

  const port = process.env.APP_PORT ?? 3000;
  const host = process.env.APP_HOST ?? '127.0.0.1';
  const remoteControlChannelService = app.get(
    ApiCompatRemoteControlChannelService,
  );
  const mockDataWsService = app.get(MockDataWsService);
  const mockDataMqttService = app.get(MockDataMqttService);
  const locationSimulatorWsService = app.get(LocationSimulatorWsService);
  const wsBridgeEnabled =
    process.env.REMOTE_CONTROL_WS_BRIDGE_ENABLED === 'true';
  remoteControlChannelService.initialize(app.getHttpServer(), {
    enabled: wsBridgeEnabled,
    path: '/api/ws/remote-control',
  });
  mockDataWsService.initialize(app.getHttpServer(), {
    enabled: process.env.MOCK_DATA_WS_ENABLED === 'true',
    path: '/api/ws/mock-data',
  });
  locationSimulatorWsService.initialize(app.getHttpServer(), {
    enabled: process.env.LOCATION_SIMULATOR_WS_ENABLED === 'true',
    path: '/api/ws/location-simulator',
  });
  await mockDataMqttService.initialize();

  await app.listen(port, host);

  console.log(`✅ 应用已启动，监听地址: ${host}:${port}`);
  // console.log(`📚 API 文档地址: http://localhost:${port}/api-docs`);
}

bootstrap().catch((error) => {
  LoggerService.logProcessError(error, 'bootstrap', {
    pid: process.pid,
    cwd: process.cwd(),
    node: process.version,
    platform: process.platform,
  });
  console.error('Application startup failed:', error);
  process.exit(1);
});
