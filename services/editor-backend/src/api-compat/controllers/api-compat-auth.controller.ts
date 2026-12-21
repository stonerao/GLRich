import { Body, Controller, Get, Logger, Post, Res } from '@nestjs/common';
import { createHash } from 'crypto';
import type { Response } from 'express';
import { AuthService } from '../../auth/auth.service';
import { isPlatformSuperAdmin } from '../../users/admin';
import { ok, bizError } from '../api-response';
import { ApiCompatAuthService } from '../services/api-compat-auth.service';

@Controller('api/auth')
export class ApiCompatAuthController {
  private readonly logger = new Logger(ApiCompatAuthController.name);

  constructor(
    private readonly authService: AuthService,
    private readonly apiCompatAuthService: ApiCompatAuthService,
  ) {}

  @Get('getPublicKey')
  async getPublicKey(@Res({ passthrough: true }) res: Response) {
    const keyInfo = this.apiCompatAuthService.getPublicKeyInfo();
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Auth-KeyId', keyInfo.keyId || 'unknown');
    res.setHeader('X-Auth-BootId', this.apiCompatAuthService.getBootId());
    res.setHeader('X-Auth-Pid', String(process.pid));
    return ok(keyInfo, '获取公钥成功');
  }

  @Post('login')
  async login(
    @Body() body: { username: string; password: string; keyId?: string; traceId?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const traceId = body.traceId || `trace-${Date.now()}`;
    const currentKeyId = this.apiCompatAuthService.getKeyId();
    const currentBootId = this.apiCompatAuthService.getBootId();

    res.setHeader('X-Auth-TraceId', traceId);
    res.setHeader('X-Auth-KeyId', currentKeyId);
    res.setHeader('X-Auth-BootId', currentBootId);
    res.setHeader('X-Auth-Pid', String(process.pid));

    const decryptResult = this.apiCompatAuthService.decryptPasswordWithMeta(body.password);

    try {
      const result = await this.authService.login({
        username: body.username,
        password: decryptResult.plaintext,
      });

      const user = result.user as Record<string, any>;
      return ok(
        {
          token: result.accessToken,
          userInfo: {
            id: user.id,
            username: user.username,
            nickname: user.username,
            email: user.email,
            avatar: user.avatar || '',
            isSuperAdmin: isPlatformSuperAdmin(user) ? 1 : 0,
          },
          traceId,
          keyId: currentKeyId,
          bootId: currentBootId,
          processId: process.pid,
        },
        '登录成功',
      );
    } catch (error) {
      const clientKeyId = body.keyId || 'none';
      const keyMatched = body.keyId ? body.keyId === currentKeyId : false;
      const passwordFingerprint = createHash('sha256')
        .update(decryptResult.plaintext || '')
        .digest('hex')
        .slice(0, 12);
      const passwordLength = (decryptResult.plaintext || '').length;
      const numericOnly = /^\d+$/.test(decryptResult.plaintext || '');

      this.logger.warn(
        `登录失败 traceId=${traceId}, username=${body.username}, clientKeyId=${clientKeyId}, serverKeyId=${currentKeyId}, bootId=${currentBootId}, pid=${process.pid}, keyMatched=${keyMatched}, decrypted=${decryptResult.decrypted}, padding=${decryptResult.padding}, pwdLen=${passwordLength}, pwdSha12=${passwordFingerprint}, numericOnly=${numericOnly}`,
      );

      const message = error instanceof Error ? error.message : '登录失败';
      return bizError(401, `${message} [traceId=${traceId}]`, {
        traceId,
        keyMatched,
        decrypted: decryptResult.decrypted,
        padding: decryptResult.padding,
        keyId: currentKeyId,
        bootId: currentBootId,
        processId: process.pid,
      });
    }
  }

  @Post('register')
  async register(
    @Body()
    body: {
      username: string;
      email: string;
      password: string;
      keyId?: string;
      traceId?: string;
    },
    @Res({ passthrough: true }) res: Response,
  ) {
    const traceId = body.traceId || `register-${Date.now()}`;
    const currentKeyId = this.apiCompatAuthService.getKeyId();
    const currentBootId = this.apiCompatAuthService.getBootId();

    res.setHeader('X-Auth-TraceId', traceId);
    res.setHeader('X-Auth-KeyId', currentKeyId);
    res.setHeader('X-Auth-BootId', currentBootId);
    res.setHeader('X-Auth-Pid', String(process.pid));

    const username = String(body.username || '').trim();
    const email = String(body.email || '').trim();
    const decryptResult = this.apiCompatAuthService.decryptPasswordWithMeta(
      body.password,
    );
    const password = decryptResult.plaintext || '';

    try {
      this.validateRegisterInput(username, email, password);

      const result = await this.authService.register({
        username,
        email,
        password,
      });

      const user = result.user as Record<string, any>;
      return ok(
        {
          token: result.accessToken,
          userInfo: {
            id: user.id,
            username: user.username,
            nickname: user.nickname || user.username,
            email: user.email,
            avatar: user.avatar || '',
          },
          traceId,
          keyId: currentKeyId,
          bootId: currentBootId,
          processId: process.pid,
        },
        '注册成功',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '注册失败';
      return bizError(400, `${message} [traceId=${traceId}]`, {
        traceId,
        keyId: currentKeyId,
        bootId: currentBootId,
        processId: process.pid,
      });
    }
  }

  @Post('logout')
  async logout() {
    return ok(null, '退出成功');
  }

  private validateRegisterInput(username: string, email: string, password: string) {
    if (!/^[a-zA-Z0-9_]{3,50}$/.test(username)) {
      throw new Error('用户名需为 3-50 个字母、数字或下划线');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('邮箱格式不正确');
    }
    if (password.length < 6 || password.length > 100) {
      throw new Error('密码长度需为 6-100 个字符');
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
      throw new Error('密码必须包含至少一个大写字母、一个小写字母和一个数字');
    }
  }
}
