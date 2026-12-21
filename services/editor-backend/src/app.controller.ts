import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { AppService } from './app.service';

/**
 * 应用控制器
 */
@ApiTags('应用')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  /**
   * 健康检查接口
   * @returns 应用健康状态
   */
  @Get('health')
  @ApiOperation({
    summary: '健康检查',
    description: '检查应用服务是否正常运行。',
  })
  @ApiResponse({
    status: 200,
    description: '应用运行正常',
    schema: {
      example: {
        status: '正常',
        message: '编辑器后端服务运行正常',
        timestamp: '2025-10-19T03:38:45.591Z',
      },
    },
  })
  getHealth() {
    return this.appService.getHealth();
  }

  /**
   * 用于负载均衡和容器编排的就绪检查，会确认数据库仍可访问。
   */
  @Get('health/ready')
  async getReadiness() {
    return this.appService.getReadiness();
  }

  /**
   * 根路由
   * @returns 欢迎信息
   */
  @Get()
  @ApiOperation({
    summary: '欢迎信息',
    description: '获取应用的欢迎信息和可用的 API 端点列表。',
  })
  @ApiResponse({
    status: 200,
    description: '成功获取欢迎信息',
    schema: {
      example: {
        message: '欢迎使用编辑器后端服务',
        version: '1.0.0',
        endpoints: {
          health: '/health',
          register: '/w3d-api/auth/register',
          login: '/w3d-api/auth/login',
          profile: '/w3d-api/users/profile',
          users: '/w3d-api/users',
        },
      },
    },
  })
  getWelcome() {
    return {
      message: '欢迎使用编辑器后端服务',
      version: '1.0.0',
      endpoints: {
        health: '/health',
        register: '/w3d-api/auth/register',
        login: '/w3d-api/auth/login',
        profile: '/w3d-api/users/profile',
        users: '/w3d-api/users',
        apiDocs: '/api-docs',
      },
    };
  }
}
