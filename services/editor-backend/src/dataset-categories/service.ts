import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager, In, Not, QueryFailedError } from 'typeorm';
import type { DataAccessUserContext } from '../data-access/db-source.service';
import { DataAccess } from '../data-access/entities/data-access.entity';
import { DataModel } from '../data-model/entities/model';
import { modelAdmin } from '../data-model/service';
import { copyDataset } from './copy';
import { DatasetCategory, rootCategory } from './entity';

type Changes = { name?: string; parentId?: string | null };
export type DatasetRef = { kind: 'access' | 'model'; id: string };

function datasetGroups(items: DatasetRef[], user: DataAccessUserContext) {
  return (['access', 'model'] as const)
    .map((kind) => {
      const ids = [
        ...new Set(
          items.filter((item) => item.kind === kind).map((item) => item.id),
        ),
      ].sort();
      return {
        entity: kind === 'access' ? DataAccess : DataModel,
        ids,
        where: {
          id: In(ids),
          ...(modelAdmin(user) ? {} : { ownerId: user.id }),
        },
      };
    })
    .filter((group) => group.ids.length > 0);
}

@Injectable()
export class DatasetCategoryService {
  constructor(private readonly db: DataSource) {}

  async list() {
    const rows = await this.db.manager.find(DatasetCategory, {
      where: { id: Not(rootCategory) },
      order: { name: 'ASC', id: 'ASC' },
    });
    return rows.map((row) => ({
      ...row,
      parentId: row.parentId === rootCategory ? null : row.parentId,
    }));
  }

  private async write<T>(work: (manager: EntityManager) => Promise<T>) {
    try {
      return await this.db.transaction(async (manager) => {
        // 树写入共享根节点行锁，避免并发移动把两个分支互相挂为父级。
        await manager.findOneOrFail(DatasetCategory, {
          where: { id: rootCategory },
          lock: { mode: 'pessimistic_write' },
        });
        return work(manager);
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        const { errno } = error.driverError as { errno?: number };
        if (errno === 1062) throw new ConflictException('同一层级已有同名分类');
        if (errno === 1451)
          throw new ConflictException('请先移出数据集和子分类，再删除此分类');
      }
      throw error;
    }
  }

  private async category(manager: EntityManager, id: string) {
    const row =
      id !== rootCategory && (await manager.findOneBy(DatasetCategory, { id }));
    if (!row) throw new NotFoundException('分类不存在');
    return row;
  }

  save(id: string | null, changes: Changes) {
    return this.write(async (manager) => {
      const row = id
        ? await this.category(manager, id)
        : manager.create(DatasetCategory, {
            id: randomUUID(),
            parentId: rootCategory,
          });
      if (changes.name !== undefined) row.name = changes.name;
      if (changes.parentId !== undefined) {
        let parent = changes.parentId
          ? await this.category(manager, changes.parentId)
          : null;
        row.parentId = parent?.id ?? rootCategory;
        while (parent) {
          if (parent.id === row.id)
            throw new BadRequestException('不能移入当前分类或其子分类');
          parent =
            parent.parentId && parent.parentId !== rootCategory
              ? await this.category(manager, parent.parentId)
              : null;
        }
      }
      if (
        row.parentId === rootCategory &&
        ['未分类', '全部数据集'].includes(row.name)
      )
        throw new ConflictException('该名称已用于系统目录');
      await manager.save(row);
      return {
        ...row,
        parentId: row.parentId === rootCategory ? null : row.parentId,
      };
    });
  }

  remove(id: string) {
    return this.write(async (manager) => {
      await manager.remove(await this.category(manager, id));
    });
  }

  transfer(
    items: DatasetRef[],
    categoryId: string | null,
    user: DataAccessUserContext,
    copyRequestId?: string,
  ) {
    return this.write(async (manager) => {
      if (categoryId) await this.category(manager, categoryId);
      const copies: DatasetRef[] = [];
      for (const { entity, ids, where } of datasetGroups(items, user)) {
        const repo = manager.getRepository<DataAccess | DataModel>(entity);
        const records = await repo.find({
          select: copyRequestId ? undefined : { id: true },
          where,
          lock: { mode: 'pessimistic_write' },
        });
        if (records.length !== ids.length)
          throw new ForbiddenException('所选数据集包含无权管理或已删除的记录');
        if (copyRequestId) {
          for (const record of records) {
            copies.push(
              await copyDataset(
                manager,
                record,
                categoryId,
                copyRequestId,
                user.id,
              ),
            );
          }
          continue;
        }
        // 分类字段禁止普通实体保存时写入，避免较早打开的编辑表单覆盖目录调整。
        await manager.query(
          `UPDATE ${repo.metadata.tableName} SET categoryId = ? WHERE id IN (?)`,
          [categoryId, ids],
        );
      }
      if (copyRequestId) return copies;
    });
  }

  deleteDatasets(items: DatasetRef[], user: DataAccessUserContext) {
    return this.db.transaction(async (manager) => {
      for (const { entity, ids, where } of datasetGroups(items, user)) {
        const result = await manager
          .getRepository<DataAccess | DataModel>(entity)
          .delete(where);
        if (result.affected !== ids.length) {
          throw new ForbiddenException(
            '所选数据集包含无权删除或已删除的记录，本次删除已取消，请刷新列表',
          );
        }
      }
    });
  }
}
