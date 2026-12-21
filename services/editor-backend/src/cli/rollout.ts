import { Injectable, Logger, SetMetadata } from '@nestjs/common';
import { cliError } from './protocol';

type Access = 'all' | 'pilot' | 'disabled';
type Writes = 'enabled' | 'paused';

export const CLI_DURING_WRITE_PAUSE = Symbol('cli-during-write-pause');
export const AllowDuringCliWritePause = () => SetMetadata(CLI_DURING_WRITE_PAUSE, true);

@Injectable()
export class CliRollout {
  readonly access: Access;
  readonly writes: Writes;
  private readonly pilotUsers: ReadonlySet<string>;

  constructor() {
    const access = process.env.GLRICH_CLI_ACCESS ?? 'all';
    const writes = process.env.GLRICH_CLI_WRITES ?? 'enabled';
    const users = (process.env.GLRICH_CLI_PILOT_USER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
    const invalidId = users.some((id) => !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
    if (!['all', 'pilot', 'disabled'].includes(access) || !['enabled', 'paused'].includes(writes) || (access === 'pilot' && invalidId)) {
      new Logger(CliRollout.name).error('Invalid GLRich CLI rollout configuration. CLI access is disabled.');
      this.access = 'disabled';
      this.writes = 'paused';
    } else {
      this.access = access as Access;
      this.writes = access === 'disabled' ? 'paused' : writes as Writes;
    }
    this.pilotUsers = new Set(users.map((id) => id.toLowerCase()));
  }

  account(userId: string) {
    const canIssue = this.access === 'all' || (this.access === 'pilot' && this.pilotUsers.has(userId.toLowerCase()));
    return { access: this.access, writes: this.writes, canIssue };
  }

  assertAccount(userId: string) {
    if (!this.account(userId).canIssue) {
      throw cliError(403, 'CLI_ACCESS_UNAVAILABLE', this.access === 'disabled' ? '当前实例已暂停 CLI 接入' : '当前账号尚未纳入 CLI 试点');
    }
  }

  assertWrites() {
    if (this.writes === 'paused') throw cliError(403, 'CLI_WRITES_PAUSED', '当前实例已暂停 CLI 写入和在线操作');
  }
}
