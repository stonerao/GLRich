import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { UsersModule } from '../users/users.module';
import { RolesModule } from '../roles/roles.module';

const resolveJwtSignOptions = (rawExpiration?: string) => {
  const normalized = String(rawExpiration || '')
    .trim()
    .toLowerCase();

  if (
    !normalized ||
    normalized === '0' ||
    normalized === 'never' ||
    normalized === 'permanent' ||
    normalized === 'false'
  ) {
    return {};
  }

  const numericExpiration = Number.parseInt(normalized, 10);
  if (Number.isFinite(numericExpiration) && numericExpiration > 0) {
    return {
      expiresIn: numericExpiration,
    };
  }

  return {};
};

/**
 * 认证模块
 * 包含认证相关的服务、控制器、策略和守卫
 */
@Module({
  imports: [
    UsersModule,
    RolesModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: resolveJwtSignOptions(
          configService.get<string>('JWT_EXPIRATION'),
        ),
      }),
    }),
  ],
  providers: [AuthService, JwtStrategy],
  controllers: [AuthController],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
