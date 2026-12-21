import { Controller, Post, Body, Get, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

/**
 * 用户控制器
 * 处理用户相关的HTTP请求
 */
@ApiTags('用户')
@Controller('w3d-api/users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /**
   * 获取当前登录用户的信息
   * @param req 请求对象，包含当前用户信息
   * @returns 当前用户的信息
   */
  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({
    summary: '获取当前用户信息',
    description: '获取当前登录用户的详细信息，需要提供有效的 JWT 令牌。'
  })
  @ApiResponse({
    status: 200,
    description: '成功获取用户信息',
    schema: {
      example: {
        id: 'd7314020-6417-43fb-99c1-d2c1af1f1f38',
        username: 'testuser',
        email: 'test@example.com',
        createdAt: '2025-10-19T03:38:53.017Z',
        updatedAt: '2025-10-19T03:38:53.017Z',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: '未授权（JWT 令牌无效或已过期）',
    schema: {
      example: {
        statusCode: 401,
        message: 'Unauthorized',
      },
    },
  })
  async getProfile(@Request() req) {
    const user = await this.usersService.findById(req.user.id);
    if (!user) {
      return { message: '用户不存在' };
    }
    const { password: _, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  /**
   * 获取所有用户列表
   * @returns 所有用户的列表
   */
  @Get()
  @ApiOperation({
    summary: '获取用户列表',
    description: '获取系统中所有用户的列表（不包含密码信息）。'
  })
  @ApiResponse({
    status: 200,
    description: '成功获取用户列表',
    schema: {
      example: [
        {
          id: 'd7314020-6417-43fb-99c1-d2c1af1f1f38',
          username: 'testuser',
          email: 'test@example.com',
          createdAt: '2025-10-19T03:38:53.017Z',
          updatedAt: '2025-10-19T03:38:53.017Z',
        },
      ],
    },
  })
  async findAll() {
    return this.usersService.findAll();
  }
}

