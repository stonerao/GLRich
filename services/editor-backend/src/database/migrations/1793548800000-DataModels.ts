import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import type { TableColumnOptions } from 'typeorm';

const text = (
  name: string,
  length: number,
  isNullable = false,
): TableColumnOptions => ({
  name,
  type: 'varchar',
  length: String(length),
  isNullable,
});
const timestamps: TableColumnOptions[] = [
  {
    name: 'createdAt',
    type: 'datetime',
    precision: 3,
    default: 'CURRENT_TIMESTAMP(3)',
  },
  {
    name: 'updatedAt',
    type: 'datetime',
    precision: 3,
    default: 'CURRENT_TIMESTAMP(3)',
    onUpdate: 'CURRENT_TIMESTAMP(3)',
  },
];
export class DataModels1793548800000 implements MigrationInterface {
  name = 'DataModels1793548800000';
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: 'data_model_groups',
        columns: [
          { ...text('id', 100), isPrimary: true },
          text('ownerId', 36),
          text('datasourceId', 100),
          text('groupName', 100),
          { name: 'sortOrder', type: 'int', default: '0' },
          { name: 'definition', type: 'json' },
          ...timestamps,
        ],
        indices: [
          {
            name: 'uq_data_model_group_owner_source_name',
            columnNames: ['ownerId', 'datasourceId', 'groupName'],
            isUnique: true,
          },
        ],
      }),
      true,
    );
    await runner.createTable(
      new Table({
        name: 'data_models',
        columns: [
          { ...text('id', 100), isPrimary: true },
          text('ownerId', 36),
          text('modelCode', 100),
          text('modelName', 100),
          text('modelType', 20),
          text('datasourceId', 100),
          text('groupId', 100, true),
          { ...text('shareType', 20), default: "'PRIVATE'" },
          { name: 'status', type: 'int', default: '1' },
          { name: 'version', type: 'int', default: '1' },
          { name: 'definition', type: 'json' },
          ...timestamps,
        ],
        indices: [
          {
            name: 'uq_data_model_owner_code',
            columnNames: ['ownerId', 'modelCode'],
            isUnique: true,
          },
          {
            name: 'ix_data_model_source_group',
            columnNames: ['datasourceId', 'groupId'],
          },
        ],
      }),
      true,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('data_models');
    await runner.dropTable('data_model_groups');
  }
}
