import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { User } from '../users/entities/user.entity';
import { RolesService } from '../roles/roles.service';

export interface AuthTokenPayload {
  id: string;
  username: string;
}

const omitPassword = <T extends { password?: string }>(
  user: T,
): Omit<T, 'password'> => {
  const sanitized = { ...user };
  delete sanitized.password;
  return sanitized;
};

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
    private rolesService: RolesService,
    private readonly dataSource: DataSource,
  ) {}

  private signAccessToken(user: Pick<User, 'id' | 'username'>) {
    return this.jwtService.sign({
      id: user.id,
      username: user.username,
    } satisfies AuthTokenPayload);
  }

  async register(createUserDto: CreateUserDto) {
    const user = await this.dataSource.transaction(async (manager) => {
      const created = await this.usersService.create(createUserDto, manager);
      await this.rolesService.assignDefaultEditorRole(created.id, manager);
      return created;
    });
    await this.usersService.updateLastLoginAt(user.id);

    return {
      message: '注册成功',
      user,
      accessToken: this.signAccessToken(user),
    };
  }

  async login(loginDto: LoginDto) {
    const { username, password } = loginDto;
    const user = await this.usersService.findByUsernameWithPassword(username);

    if (!user || user.status !== 1) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    const isPasswordValid = await this.usersService.validatePassword(
      password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    await this.usersService.updateLastLoginAt(user.id);

    return {
      message: '登录成功',
      user: omitPassword(user),
      accessToken: this.signAccessToken(user),
    };
  }

  async validateUser(payload: AuthTokenPayload) {
    if (!payload?.id) {
      throw new UnauthorizedException('用户不存在');
    }

    const user = await this.usersService.findById(payload.id);
    if (!user) {
      throw new UnauthorizedException('用户不存在');
    }
    if (user.status !== 1) {
      throw new UnauthorizedException('账号已停用');
    }

    return user;
  }
}
