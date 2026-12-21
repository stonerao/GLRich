import { Injectable, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  getLocalDevAuthUserContext,
  isLocalDevAuthRequest,
} from '../local-dev-auth';

type LocalDevAuthRequest = {
  headers?: {
    authorization?: string | string[];
  };
  user?: unknown;
};

/**
 * JWT 璁よ瘉瀹堝崼
 * 鐢ㄤ簬淇濇姢闇€瑕佽璇佺殑璺敱
 * 鏀寔 @Public() 瑁呴グ鍣ㄨ烦杩囪璇?
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    // 妫€鏌ユ槸鍚︽爣璁颁簡 @Public()
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<LocalDevAuthRequest>();
    if (isLocalDevAuthRequest(request)) {
      const user = getLocalDevAuthUserContext();
      if (user) {
        request.user = user;
        return true;
      }
    }
    return super.canActivate(context);
  }
}
