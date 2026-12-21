import { IsEmail, IsString, MinLength, MaxLength, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * 创建用户的数据传输对象
 */
export class CreateUserDto {
  /**
   * 用户名
   * - 长度：3-50个字符
   * - 只能包含字母、数字和下划线
   */
  @ApiProperty({
    description: '用户名（3-50个字符，只能包含字母、数字和下划线）',
    example: 'testuser',
    minLength: 3,
    maxLength: 50,
    pattern: '^[a-zA-Z0-9_]+$',
  })
  @IsString({ message: '用户名必须是字符串' })
  @MinLength(3, { message: '用户名长度至少为3个字符' })
  @MaxLength(50, { message: '用户名长度不能超过50个字符' })
  @Matches(/^[a-zA-Z0-9_]+$/, { message: '用户名只能包含字母、数字和下划线' })
  username: string;

  /**
   * 邮箱
   */
  @ApiProperty({
    description: '邮箱地址',
    example: 'test@example.com',
    format: 'email',
  })
  @IsEmail({}, { message: '邮箱格式不正确' })
  email: string;

  /**
   * 密码
   * - 长度：6-100个字符
   * - 必须包含至少一个大写字母、一个小写字母和一个数字
   */
  @ApiProperty({
    description: '密码（6-100个字符，必须包含至少一个大写字母、一个小写字母和一个数字）',
    example: '<your-password>',
    minLength: 6,
    maxLength: 100,
  })
  @IsString({ message: '密码必须是字符串' })
  @MinLength(6, { message: '密码长度至少为6个字符' })
  @MaxLength(100, { message: '密码长度不能超过100个字符' })
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: '密码必须包含至少一个大写字母、一个小写字母和一个数字',
  })
  password: string;
}

