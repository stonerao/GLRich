import * as fs from 'node:fs';
import * as path from 'node:path';
import { ConflictException } from '@nestjs/common';
import type { QueryRunner } from 'typeorm';
import { getW3DRuntimePaths } from '../../config/runtime-paths';
import { FileSource } from '../entities/file-source.entity';
import type { FileJournal } from './types';
import { drop, exists, managedTable } from './sql';

export class FileJournals {
  readonly root = path.join(
    getW3DRuntimePaths().runtimeRoot,
    'file-source-changes',
  );
  private pending(id: string) {
    return path.join(this.root, 'pending-' + id + '.json');
  }
  private history(sourceId: string, version: number) {
    return path.join(this.root, sourceId + '-v' + version + '.json');
  }
  save(journal: FileJournal) {
    fs.mkdirSync(this.root, { recursive: true });
    const destination = this.pending(journal.id),
      temporary = destination + '.writing';
    fs.writeFileSync(temporary, JSON.stringify(journal));
    fs.renameSync(temporary, destination);
  }
  listPending() {
    if (!fs.existsSync(this.root)) return [];
    return fs
      .readdirSync(this.root)
      .filter((name) => /^pending-[0-9a-f-]+\.json$/.test(name))
      .map(
        (name) =>
          JSON.parse(
            fs.readFileSync(path.join(this.root, name), 'utf8'),
          ) as FileJournal,
      );
  }
  historyFor(sourceId: string) {
    if (!fs.existsSync(this.root)) return [];
    return fs
      .readdirSync(this.root)
      .filter(
        (name) => name.startsWith(sourceId + '-v') && name.endsWith('.json'),
      )
      .map(
        (name) =>
          JSON.parse(
            fs.readFileSync(path.join(this.root, name), 'utf8'),
          ) as FileJournal,
      );
  }
  async swapped(runner: QueryRunner, journal: FileJournal) {
    return (
      journal.entries.length > 0 &&
      (await exists(runner, journal.entries[0].previous))
    );
  }
  async recover(runner: QueryRunner, journal: FileJournal) {
    const source = await runner.manager.findOneBy(FileSource, { id: journal.sourceId });
    if ((!source && journal.action === 'DELETE') ||
        (source && source.currentVersion >= journal.nextVersion && journal.action === 'UPDATE')) {
      await this.finish(runner, journal);
    } else if (source?.currentVersion === journal.baseVersion) {
      await this.restore(runner, journal);
    } else {
      throw new ConflictException('文件更新恢复状态不一致，请保留变更日志后检查该来源');
    }
  }
  async restore(runner: QueryRunner, journal: FileJournal) {
    if (await this.swapped(runner, journal)) {
      // MySQL RENAME TABLE 一次交换所有工作表；回滚也必须整批交换。
      const pairs = journal.entries.flatMap((entry) => [
        ...(journal.action === 'DELETE'
          ? []
          : [
              `${managedTable(journal.sourceId, entry.table)} TO ${managedTable(journal.sourceId, entry.stage)}`,
            ]),
        `${managedTable(journal.sourceId, entry.previous)} TO ${managedTable(journal.sourceId, entry.table)}`,
      ]);
      await runner.query('RENAME TABLE ' + pairs.join(', '));
    }
    await drop(runner, journal.sourceId, [
      ...journal.entries.flatMap((entry) => [entry.stage, entry.incoming]),
      ...(journal.action === 'UPDATE'
        ? journal.backups.map((entry) => entry.table)
        : []),
    ]);
    fs.rmSync(this.pending(journal.id), { force: true });
  }
  async finish(runner: QueryRunner, journal: FileJournal) {
    await drop(
      runner,
      journal.sourceId,
      journal.entries.flatMap((entry) => [entry.previous, entry.incoming]),
    );
    if (journal.action === 'DELETE') {
      await drop(
        runner,
        journal.sourceId,
        journal.backups.map((entry) => entry.table),
      );
      this.removeHistory(journal.sourceId);
      fs.rmSync(this.pending(journal.id), { force: true });
      return;
    }
    const pending = this.pending(journal.id),
      destination = this.history(journal.sourceId, journal.nextVersion);
    if (fs.existsSync(pending)) fs.renameSync(pending, destination);
  }
  removeHistory(sourceId: string) {
    for (const journal of this.historyFor(sourceId))
      fs.rmSync(this.history(sourceId, journal.nextVersion), { force: true });
  }
}
