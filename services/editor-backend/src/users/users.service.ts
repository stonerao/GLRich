import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, type EntityManager } from 'typeorm';
import { compare, hash } from 'bcryptjs';
import { randomUUID } from 'crypto';
import { UserRole } from '../user-roles/entities/user-role.entity';
import { isPlatformSuperAdmin } from './admin';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';

type ManagedUserFields = Partial<
  Pick<User, 'nickname' | 'status' | 'accessTimeLimitIds' | 'isSuperAdmin' | 'remark'>
>;

const omitPassword = <T extends { password?: string }>(
  user: T,
): Omit<T, 'password'> => {
  const sanitized = { ...user };
  delete sanitized.password;
  return sanitized;
};

/**
 * 用户服务
 * 处理用户相关的业务逻辑
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
  ) {}

  /**
   * 创建新用户
   * @param createUserDto 创建用户的数据传输对象
   * @returns 创建的用户对象（不包含密码）
   */
  async create(
    createUserDto: CreateUserDto,
    manager?: EntityManager,
    fields?: ManagedUserFields,
  ): Promise<Omit<User, 'password'>> {
    const { username, email, password } = createUserDto;
    const repository = manager ? manager.getRepository(User) : this.usersRepository;

    // 检查用户名是否已存在
    const existingUserByUsername = await repository.findOne({
      where: { username },
    });
    if (existingUserByUsername) {
      throw new ConflictException('用户名已存在');
    }

    // 检查邮箱是否已存在
    const existingUserByEmail = await repository.findOne({
      where: { email },
    });
    if (existingUserByEmail) {
      throw new ConflictException('邮箱已被注册');
    }

    // 对密码进行加密
    const hashedPassword = await hash(password, 10);

    // 创建新用户
    const user = repository.create({
      username,
      nickname: fields?.nickname || username,
      email,
      password: hashedPassword,
      status: fields?.status ?? 1,
      accessTimeLimitIds: fields?.accessTimeLimitIds ?? [],
      isSuperAdmin: fields?.isSuperAdmin ?? 0,
      remark: fields?.remark,
    });

    const savedUser = await repository.save(user);

    // 返回用户信息（不包含密码）
    return omitPassword(savedUser);
  }

  /**
   * 根据用户名查找用户
   * @param username 用户名
   * @returns 用户对象或 null
   */
  async findByUsername(username: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { username },
    });
  }

  async findByUsernameWithPassword(username: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.username = :username', { username })
      .getOne();
  }

  /**
   * 根据用户ID查找用户
   * @param id 用户ID
   * @returns 用户对象或 null
   */
  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { id },
    });
  }

  private async findByIdWithPassword(id: string): Promise<User | null> {
    return this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.id = :id', { id })
      .getOne();
  }

  async updateLastLoginAt(id: string): Promise<void> {
    await this.usersRepository.update(id, {
      lastLoginAt: new Date(),
    });
  }

  async rotateAuthTokenVersion(
    id: string,
  ): Promise<{ authTokenVersion: string; lastLoginAt: Date }> {
    const authTokenVersion = randomUUID();
    const lastLoginAt = new Date();

    await this.usersRepository.update(id, {
      authTokenVersion,
      lastLoginAt,
    });

    return {
      authTokenVersion,
      lastLoginAt,
    };
  }

  /**
   * 验证用户密码
   * @param plainPassword 明文密码
   * @param hashedPassword 加密后的密码
   * @returns 密码是否匹配
   */
  validatePassword(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return compare(plainPassword, hashedPassword);
  }

  /**
   * 获取所有用户（不包含密码）
   * @returns 用户列表
   */
  async findAll(): Promise<Omit<User, 'password'>[]> {
    const users = await this.usersRepository.find();
    return users.map((user) => omitPassword(user));
  }

  async findPage(
    page: number,
    size: number,
    filter?: { username?: string; nickname?: string; status?: number },
  ): Promise<{
    current: number;
    size: number;
    total: number;
    pages: number;
    records: Omit<User, 'password'>[];
  }> {
    const qb = this.usersRepository.createQueryBuilder('u');

    if (filter?.username) {
      qb.andWhere('u.username LIKE :username', {
        username: `%${filter.username}%`,
      });
    }

    if (filter?.nickname) {
      qb.andWhere('u.nickname LIKE :nickname', {
        nickname: `%${filter.nickname}%`,
      });
    }

    if (filter?.status !== undefined && filter.status !== null) {
      qb.andWhere('u.status = :status', {
        status: filter.status,
      });
    }

    const current = page > 0 ? page : 1;
    const pageSize = size > 0 ? size : 10;

    qb.skip((current - 1) * pageSize)
      .take(pageSize)
      .orderBy('u.createdAt', 'DESC');

    const [list, total] = await qb.getManyAndCount();
    const records = list.map((user) => omitPassword(user));

    return {
      current,
      size: pageSize,
      total,
      pages: Math.ceil(total / pageSize),
      records,
    };
  }

  async withManagedUsers<T>(
    ids: string[],
    canManageAdmins: boolean,
    operation: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (
      !Array.isArray(ids) ||
      ids.some((id) => typeof id !== 'string' || !id.trim())
    ) {
      throw new BadRequestException('请选择有效账号');
    }
    const uniqueIds = [...new Set(ids)];
    return this.usersRepository.manager.transaction(async (manager) => {
      const users = await manager.getRepository(User).find({
        where: { id: In(uniqueIds) },
        order: { id: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (users.length !== uniqueIds.length) {
        throw new NotFoundException('部分账号已不存在，请刷新列表');
      }
      if (!canManageAdmins && users.some(isPlatformSuperAdmin)) {
        throw new ForbiddenException('只有超级管理员可管理超级管理员账号');
      }
      return operation(manager);
    });
  }

  async updateUser(
    id: string,
    data: ManagedUserFields & Partial<Pick<User, 'username' | 'email'>>,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager?.getRepository(User) ?? this.usersRepository;
    const user = await repository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    if (data.username && data.username !== user.username) {
      const existed = await repository.findOne({
        where: { username: data.username },
      });
      if (existed && existed.id !== id) {
        throw new ConflictException('用户名已存在');
      }
      user.username = data.username;
    }

    if (data.email && data.email !== user.email) {
      const existed = await repository.findOne({
        where: { email: data.email },
      });
      if (existed && existed.id !== id) {
        throw new ConflictException('邮箱已被注册');
      }
      user.email = data.email;
    }

    if (data.nickname !== undefined) {
      user.nickname = data.nickname || user.username;
    }

    if (data.status !== undefined) {
      user.status = data.status;
    }

    if (data.accessTimeLimitIds !== undefined) {
      user.accessTimeLimitIds = data.accessTimeLimitIds;
    }

    if (data.isSuperAdmin !== undefined) {
      user.isSuperAdmin = data.isSuperAdmin;
    }

    if (data.remark !== undefined) {
      user.remark = data.remark;
    }

    await repository.save(user);
  }

  async deleteUser(id: string, manager: EntityManager): Promise<void> {
    const repository = manager.getRepository(User);
    const user = await repository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    await manager.getRepository(UserRole).delete({ userId: id });
    await repository.remove(user);
  }

  private async hashNewPassword(newPassword: string): Promise<string> {
    if (!newPassword || newPassword.length < 6) {
      throw new BadRequestException('新密码长度至少6位');
    }
    return hash(newPassword, 10);
  }

  async setPassword(
    id: string,
    newPassword: string,
    manager: EntityManager,
  ): Promise<void> {
    const result = await manager.getRepository(User).update(id, {
      password: await this.hashNewPassword(newPassword),
    });
    if (!result.affected) {
      throw new NotFoundException('用户不存在');
    }
  }

  async changePassword(
    id: string,
    newPassword: string,
    oldPassword: string,
  ): Promise<void> {
    if (!oldPassword) throw new BadRequestException('请输入当前密码');
    const user = await this.findByIdWithPassword(id);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    if (!(await this.validatePassword(oldPassword, user.password))) {
      throw new BadRequestException('旧密码不正确');
    }

    const result = await this.usersRepository.update(
      { id, password: user.password },
      { password: await this.hashNewPassword(newPassword) },
    );
    if (!result.affected) {
      throw new ConflictException('密码已更新，请重新输入当前密码');
    }
  }

  async updateStatusBatch(
    userIds: string[],
    status: number,
    manager: EntityManager,
  ): Promise<number> {
    if (!userIds.length) {
      return 0;
    }

    const result = await manager
      .getRepository(User)
      .createQueryBuilder()
      .update(User)
      .set({ status })
      .whereInIds(userIds)
      .execute();

    return result.affected || 0;
  }

  async getUserAccessTimeLimits(userId: string): Promise<string[]> {
    const user = await this.findById(userId);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    return user.accessTimeLimitIds || [];
  }
}
