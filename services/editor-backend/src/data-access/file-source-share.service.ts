import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { Role } from '../roles/entities/role.entity';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { FileSource } from './entities/file-source.entity';
import { FileSourceShare } from './entities/file-source-share.entity';
import { SourceShare } from './entities/source-share.entity';
import { SourceShareManager, type OwnedSource } from './source-share-manager';

@Injectable()
export class FileSourceShareService extends SourceShareManager {
  constructor(
    @InjectRepository(FileSourceShare) shares: Repository<FileSourceShare>,
    @InjectRepository(FileSource) sources: Repository<FileSource>,
    @InjectRepository(User) users: Repository<User>,
    @InjectRepository(Role) roles: Repository<Role>,
    @InjectRepository(UserRole) userRoles: Repository<UserRole>,
  ) {
    super(
      shares as unknown as Repository<SourceShare>,
      sources as unknown as Repository<OwnedSource>,
      users,
      roles,
      userRoles,
      '文件来源',
    );
  }
}
