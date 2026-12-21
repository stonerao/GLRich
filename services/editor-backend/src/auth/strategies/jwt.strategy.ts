import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';

/**
 * JWT 策略
 * 用于验证 JWT 令牌
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private authService: AuthService,
  ) {
    super({
      // 从请求头的 Authorization 字段中提取 JWT 令牌
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      // JWT 密钥
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  /**
   * 验证 JWT 令牌
   * @param payload JWT 令牌的负载
   * @returns 用户对象
   */
  async validate(payload: any) {
    return this.authService.validateUser(payload);
  }
}

