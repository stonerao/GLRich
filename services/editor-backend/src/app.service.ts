import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

/**
 * 应用服务
 */
@Injectable()
export class AppService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * 获取应用健康状态
   * @returns 健康状态信息
   */
  getHealth() {
    return {
      status: '正常',
      message: '编辑器后端服务运行正常',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * 就绪检查会验证数据库连接，供 Docker Compose 在接入流量前使用。
   */
  async getReadiness() {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('数据库暂不可用');
    }

    return {
      status: 'ok',
      database: 'ready',
      timestamp: new Date().toISOString(),
    };
  }
}
