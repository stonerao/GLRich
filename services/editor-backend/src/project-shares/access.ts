import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { ProjectShare } from './entities/project-share.entity';

// 保留旧 UUID 凭证，已获准的会话用前缀记录在同一令牌槽位中。
const ADMITTED = 'admitted:';

export function hashShareToken(token?: string) {
  return token ? createHash('sha256').update(token).digest('hex') : undefined;
}

export function hasShareCredential(
  share: ProjectShare,
  tokenHash?: string,
  admittedOnly = false,
) {
  return Boolean(
    tokenHash &&
    (share.tokens || []).some((entry) => {
      const admitted = entry.startsWith(ADMITTED);
      const token = admitted ? entry.slice(ADMITTED.length) : entry;
      return (!admittedOnly || admitted) && hashShareToken(token) === tokenHash;
    }),
  );
}

export function admitShareToken(share: ProjectShare, token: string) {
  return [
    ...(share.tokens || []).filter(
      (entry) => entry !== token && entry !== ADMITTED + token,
    ),
    ADMITTED + token,
  ].slice(-20);
}

export function assertShareRead(share: ProjectShare, tokenHash?: string) {
  if (
    share.status !== 1 ||
    (share.expireTime && share.expireTime.getTime() <= Date.now())
  ) {
    throw new ForbiddenException('分享不存在或已失效');
  }
  if (share.hasPassword === 1 && !hasShareCredential(share, tokenHash)) {
    throw new UnauthorizedException('分享访问令牌无效');
  }
  if (share.maxVisitCount && !hasShareCredential(share, tokenHash, true)) {
    throw new ForbiddenException('分享会话尚未获准访问');
  }
}
