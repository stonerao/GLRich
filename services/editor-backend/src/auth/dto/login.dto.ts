import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * 登录数据传输对象
 */
export class LoginDto {
  /**
   * 用户名
   */
  @ApiProperty({
    description: '用户名',
    example: 'testuser',
    minLength: 1,
  })
  @IsString({ message: '用户名必须是字符串' })
  @MinLength(1, { message: '用户名不能为空' })
  username: string;

  /**
   * 密码
   */
  @ApiProperty({
    description: '密码',
    example: '<your-password>',
    minLength: 1,
  })
  @IsString({ message: '密码必须是字符串' })
  @MinLength(1, { message: '密码不能为空' })
  password: string;
}

