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
import { ModelAccessService, type ModelPrincipal } from '../access.service';
import { ModelDependenciesService } from './dependencies.service';
import type { ModelDependency } from './types';

type ModelReadContext = {
  principal?: ModelPrincipal;
  share?: { shareCode: string; shareToken?: string };
  accessToken?: string;
};
type Reader =
  | { kind: 'user'; userId: string }
  | { kind: 'share'; shareCode: string; tokenHash?: string }
  | { kind: 'public' };
type AccessClaims = { asset: ModelDependency; reader: Reader };
const AUDIENCE = 'w3d-model-bytes';
const TOKEN_TTL_SECONDS = 300;

@Injectable()
export class ModelFileAccessService {
  constructor(
    private readonly dependencies: ModelDependenciesService,
    private readonly access: ModelAccessService,
    private readonly jwt: JwtService,
    @InjectRepository(ProjectShare)
    private readonly shares: Repository<ProjectShare>,
    @InjectRepository(ProjectRelease)
    private readonly releases: Repository<ProjectRelease>,
  ) {}

  private tokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async shareReference(
    reader: Extract<Reader, { kind: 'share' }>,
    id: string,
    filename: string,
    version?: string,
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
      ? (dependencies as ModelDependency[]).find(
          (item) =>
            item.kind === 'model' &&
            item.modelId === id &&
            item.filename === filename &&
            (!version || item.version === version),
        )
      : undefined;
    if (!reference) throw new ForbiddenException('模型不属于此分享的发布依赖');
    return reference;
  }

  async authorize(
    id: string,
    filename: string,
    version: string | undefined,
    context: ModelReadContext,
  ) {
    let reader: Reader;
    let claimReference: ModelDependency | undefined;
    if (context.accessToken) {
      let claims: AccessClaims;
      try {
        claims = await this.jwt.verifyAsync<AccessClaims>(context.accessToken, {
          audience: AUDIENCE,
          algorithms: ['HS256'],
        });
      } catch {
        throw new UnauthorizedException('模型访问令牌无效或已过期');
      }
      if (
        !claims.asset ||
        claims.asset.kind !== 'model' ||
        claims.asset.modelId !== id ||
        claims.asset.filename !== filename ||
        (version && claims.asset.version !== version)
      )
        throw new ForbiddenException('模型访问令牌与依赖不匹配');
      reader = claims.reader;
      claimReference = claims.asset;
      version = claims.asset.version;
    } else if (context.share) {
      reader = {
        kind: 'share',
        shareCode: context.share.shareCode,
        tokenHash: context.share.shareToken
          ? this.tokenHash(context.share.shareToken)
          : undefined,
      };
    } else
      reader = context.principal
        ? { kind: 'user', userId: context.principal.id }
        : { kind: 'public' };
    let reference: ModelDependency;
    if (reader.kind === 'share')
      reference = await this.shareReference(reader, id, filename, version);
    else {
      if (reader.kind !== 'user' && reader.kind !== 'public')
        throw new UnauthorizedException('模型访问身份无效');
      if (reader.kind === 'public') {
        const model = await this.dependencies.findModel(id);
        await this.access.assertRead(undefined, model.scope, model.projectId);
      }
      reference = (await this.dependencies.collectDependency(
        { modelId: id, filename, version },
        { userId: reader.kind === 'user' ? reader.userId : '' },
      ))!;
    }
    if (
      (version && reference.version !== version) ||
      (claimReference && reference.sha256 !== claimReference.sha256)
    )
      throw new ConflictException('模型版本不匹配');
    return { model: await this.dependencies.findModel(id), reference, reader };
  }

  private url(reference: ModelDependency) {
    return `/models/${encodeURIComponent(reference.modelId)}/versions/${encodeURIComponent(reference.version)}/${reference.filename.split('/').map(encodeURIComponent).join('/')}`;
  }

  async createAccessUrl(
    id: string,
    filename: string,
    version: string | undefined,
    context: ModelReadContext,
  ) {
    const authorized = await this.authorize(id, filename, version, context);
    const token = await this.jwt.signAsync(
      { asset: authorized.reference, reader: authorized.reader },
      { audience: AUDIENCE, algorithm: 'HS256', expiresIn: TOKEN_TTL_SECONDS },
    );
    return {
      url: `${this.url(authorized.reference)}?accessToken=${encodeURIComponent(token)}`,
      expiresAt: new Date(Date.now() + TOKEN_TTL_SECONDS * 1000).toISOString(),
      reference: authorized.reference,
    };
  }

  async read(
    id: string,
    filename: string,
    version: string | undefined,
    context: ModelReadContext,
  ) {
    const { model, reference } = await this.authorize(
      id,
      filename,
      version,
      context,
    );
    return this.dependencies.readAuthorizedBytes(model, reference);
  }
}
