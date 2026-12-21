import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { LoginDto } from './dto/login.dto';

/**
 * 认证控制器
 * 处理用户注册和登录的HTTP请求
 */
@ApiTags('认证')
@Controller('w3d-api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * 用户注册接口
   * @param createUserDto 创建用户的数据传输对象
   * @returns 注册成功的用户信息和访问令牌
   */
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: '用户注册',
    description: '创建新用户账号，密码将被加密存储。注册成功后返回用户信息和 JWT 令牌。'
  })
  @ApiBody({
    type: CreateUserDto,
    description: '用户注册信息',
    examples: {
      example1: {
        summary: '注册示例',
        value: {
          username: 'testuser',
          email: 'test@example.com',
          password: '<your-password>',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: '注册成功',
    schema: {
      example: {
        message: '注册成功',
        user: {
          id: 'd7314020-6417-43fb-99c1-d2c1af1f1f38',
          username: 'testuser',
          email: 'test@example.com',
          createdAt: '2025-10-19T03:38:53.017Z',
          updatedAt: '2025-10-19T03:38:53.017Z',
        },
        accessToken: '<access-token>',
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: '请求参数错误（用户名、邮箱或密码格式不正确）',
    schema: {
      example: {
        statusCode: 400,
        message: ['密码必须包含至少一个大写字母、一个小写字母和一个数字'],
        error: 'Bad Request',
      },
    },
  })
  @ApiResponse({
    status: 409,
    description: '用户名或邮箱已存在',
    schema: {
      example: {
        statusCode: 409,
        message: '用户名已存在',
        error: 'Conflict',
      },
    },
  })
  async register(@Body() createUserDto: CreateUserDto) {
    return this.authService.register(createUserDto);
  }

  /**
   * 用户登录接口
   * @param loginDto 登录数据传输对象
   * @returns 登录成功的用户信息和访问令牌
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '用户登录',
    description: '使用用户名和密码登录，成功后返回 JWT 令牌用于后续请求认证。'
  })
  @ApiBody({
    type: LoginDto,
    description: '登录凭证',
    examples: {
      example1: {
        summary: '登录示例',
        value: {
          username: 'testuser',
          password: '<your-password>',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: '登录成功',
    schema: {
      example: {
        message: '登录成功',
        user: {
          id: 'd7314020-6417-43fb-99c1-d2c1af1f1f38',
          username: 'testuser',
          email: 'test@example.com',
          createdAt: '2025-10-19T03:38:53.017Z',
          updatedAt: '2025-10-19T03:38:53.017Z',
        },
        accessToken: '<access-token>',
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: '用户名或密码错误',
    schema: {
      example: {
        statusCode: 401,
        message: '用户名或密码错误',
        error: 'Unauthorized',
      },
    },
  })
  async login(@Body() loginDto: LoginDto) {
    return this.authService.login(loginDto);
  }
}

