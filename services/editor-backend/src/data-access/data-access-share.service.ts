import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { DataAccess } from './entities/data-access.entity';
import { DataAccessShare } from './entities/data-access-share.entity';
import { SourceShare } from './entities/source-share.entity';
import { SourceShareManager, type OwnedSource } from './source-share-manager';
import { assertShareableAccess } from './data-access-share-policy';

@Injectable()
export class DataAccessShareService extends SourceShareManager {
  constructor(
    @InjectRepository(DataAccessShare) shares: Repository<DataAccessShare>,
    @InjectRepository(DataAccess) sources: Repository<DataAccess>,
    @InjectRepository(User) private readonly shareUsers: Repository<User>,
    @InjectRepository(Role) roles: Repository<Role>,
    @InjectRepository(UserRole) userRoles: Repository<UserRole>,
  ) {
    super(
      shares as unknown as Repository<SourceShare>,
      sources as unknown as Repository<OwnedSource>,
      shareUsers,
      roles,
      userRoles,
      '数据接入',
    );
  }

  async add(...args: Parameters<SourceShareManager['add']>) {
    const source = await this.assertManager(args[0], args[2]);
    await this.assertShareable(source as DataAccess);
    return super.add(...args);
  }

  async setStatus(...args: Parameters<SourceShareManager['setStatus']>) {
    if (args[2] === 1) {
      const source = await this.assertManager(args[0], args[3]);
      await this.assertShareable(source as DataAccess);
    }
    return super.setStatus(...args);
  }

  private async assertShareable(source: DataAccess) {
    assertShareableAccess(source);
    if (
      !source.ownerId ||
      !(await this.shareUsers.exists({
        where: { id: source.ownerId, status: 1 },
      }))
    )
      throw new BadRequestException('数据接入所有者当前不可用');
  }
}
