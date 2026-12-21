import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import { createHash } from 'node:crypto';
import { ProjectShare } from '../../project-shares/entities/project-share.entity';
import { assertShareRead } from '../../project-shares/access';
import { ProjectRelease } from '../../project-releases/entities/project-release.entity';
import { ResourcesService } from '../resources.service';
import {
  ResourceAccessService,
  type ResourcePrincipal,
} from '../access.service';
import type { ResourcePart, ResourceReference } from './types';

export type ResourceReadContext = {
  principal?: ResourcePrincipal;
  share?: { shareCode: string; shareToken?: string };
  accessToken?: string;
};
type Reader =
  | { kind: 'user'; userId: string }
  | { kind: 'share'; shareCode: string; tokenHash?: string }
  | { kind: 'public' };
type AccessClaims = { asset: ResourceReference; reader: Reader };
const AUDIENCE = 'w3d-resource-bytes';
const TOKEN_TTL_SECONDS = 300;

@Injectable()
export class ResourceFileAccessService {
  constructor(
    private readonly resources: ResourcesService,
    private readonly access: ResourceAccessService,
    private readonly jwt: JwtService,
    @InjectRepository(ProjectShare)
    private readonly shares: Repository<ProjectShare>,
    @InjectRepository(ProjectRelease)
    private readonly releases: Repository<ProjectRelease>,
  ) {}

  private tokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  async resolveAccess(url: string, context: ResourceReadContext) {
    const target = await this.resources.targetFromUrl(url);
    if (!target) throw new ForbiddenException('不是受控资源地址');
    const resource = await this.resources.findResource(target.resourceId);
    const reference = await this.resources.referenceFor(resource, target.role || 'file');
    if (target.version && target.version !== reference.version)
      throw new ConflictException('资源版本已变化');
    return this.createAccessUrl(reference.resourceId, reference.version, reference.role, context);
  }

  async fontCss(id: string, context: ResourceReadContext) {
    const resource = await this.resources.findResource(id);
    if (resource.resourceType !== 'font') throw new ForbiddenException('不是字体资源');
    const reference = await this.resources.referenceFor(resource, 'file');
    await this.authorize(id, reference.version, 'file', context);
    const metadata = resource.metadata || {};
    const family = JSON.stringify(String(metadata.fontFamily || resource.resourceName));
    const format = String(metadata.format || 'truetype');
    const normalized = format === 'ttf' ? 'truetype' : format === 'otf' ? 'opentype' : format;
    if (!['truetype', 'opentype', 'woff', 'woff2'].includes(normalized)) throw new ConflictException('字体格式无效');
    const weight = /^(normal|bold|[1-9]00)$/.test(String(metadata.fontWeight)) ? metadata.fontWeight : 'normal';
    const style = ['normal', 'italic', 'oblique'].includes(String(metadata.fontStyle)) ? metadata.fontStyle : 'normal';
    return { css: `@font-face { font-family: ${family}; src: url('${this.resources.versionUrl(id, reference.version, 'file')}') format('${normalized}'); font-weight: ${weight}; font-style: ${style}; font-display: swap; }` };
  }

  private async shareReference(
    reader: Extract<Reader, { kind: 'share' }>,
    id: string,
    version: string,
    role: ResourcePart,
  ) {
    const share = await this.shares.findOne({
      where: { shareCode: reader.shareCode, status: 1 },
    });
    if (
      !share ||
      (share.expireTime && share.expireTime.getTime() <= Date.now())
    )
      throw new ForbiddenException('分享不存在或已失效');
    assertShareRead(share, reader.tokenHash);
    const release = await this.releases.findOne({
      where: { id: share.releaseId, projectId: share.projectId },
    });
    const dependencies: unknown = release?.configSnapshot?.assetDependencies;
    const reference = Array.isArray(dependencies)
      ? (dependencies as ResourceReference[]).find(
          (item) =>
            item.kind === 'resource' &&
            item.resourceId === id &&
            item.version === version &&
            item.role === role,
        )
      : undefined;
    if (!reference) throw new ForbiddenException('资源不属于此分享的发布依赖');
    return reference;
  }

  async authorize(
    id: string,
    version: string,
    role: ResourcePart,
    context: ResourceReadContext,
  ) {
    let reader: Reader;
    let claimReference: ResourceReference | undefined;
    if (context.accessToken) {
      let claims: AccessClaims;
      try {
        claims = await this.jwt.verifyAsync<AccessClaims>(context.accessToken, {
          audience: AUDIENCE,
          algorithms: ['HS256'],
        });
      } catch {
        throw new UnauthorizedException('资源访问令牌无效或已过期');
      }
      if (
        !claims.asset ||
        claims.asset.kind !== 'resource' ||
        claims.asset.resourceId !== id ||
        claims.asset.version !== version ||
        claims.asset.role !== role
      )
        throw new ForbiddenException('资源访问令牌与依赖不匹配');
      reader = claims.reader;
      claimReference = claims.asset;
    } else if (context.share) {
      reader = {
        kind: 'share',
        shareCode: context.share.shareCode,
        tokenHash: context.share.shareToken
          ? this.tokenHash(context.share.shareToken)
          : undefined,
      };
    } else {
      reader = context.principal
        ? { kind: 'user', userId: context.principal.id }
        : { kind: 'public' };
    }
    const resource = await this.resources.findResource(id);
    let reference: ResourceReference;
    if (reader.kind === 'share') {
      reference = await this.shareReference(reader, id, version, role);
    } else {
      if (reader.kind !== 'user' && reader.kind !== 'public')
        throw new UnauthorizedException('资源访问身份无效');
      reference = await this.resources.referenceFor(resource, role);
      await this.access.assertAssetRead(
        reader.kind === 'user' ? { id: reader.userId } : undefined,
        resource.scope,
        resource.projectId,
        reference, resource.metadata?.releasePins || [],
      );
    }
    if (
      reference.version !== version ||
      (claimReference && reference.sha256 !== claimReference.sha256)
    )
      throw new ConflictException('资源版本不匹配');
    return { resource, reference, reader };
  }

  async createAccessUrl(
    id: string,
    version: string,
    role: ResourcePart,
    context: ResourceReadContext,
  ) {
    const authorized = await this.authorize(id, version, role, context);
    const token = await this.jwt.signAsync(
      { asset: authorized.reference, reader: authorized.reader },
      { audience: AUDIENCE, algorithm: 'HS256', expiresIn: TOKEN_TTL_SECONDS },
    );
    return {
      url: `${this.resources.versionUrl(id, version, role)}?accessToken=${encodeURIComponent(token)}`,
      expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString(),
      reference: authorized.reference,
    };
  }

  async read(
    id: string,
    version: string,
    role: ResourcePart,
    context: ResourceReadContext,
  ) {
    const { resource, reference } = await this.authorize(
      id,
      version,
      role,
      context,
    );
    return this.resources.readAuthorizedBytes(resource, reference);
  }
}
