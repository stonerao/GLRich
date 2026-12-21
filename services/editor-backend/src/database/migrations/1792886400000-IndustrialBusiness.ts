import { MigrationInterface, QueryRunner, Table } from 'typeorm';
import type { TableColumnOptions } from 'typeorm';

const varchar = (
  name: string,
  length: number,
  isNullable = false,
): TableColumnOptions => ({
  name,
  type: 'varchar',
  length: String(length),
  isNullable,
});
const integer = (name: string, defaultValue?: string): TableColumnOptions => ({
  name,
  type: 'int',
  unsigned: true,
  ...(defaultValue ? { default: defaultValue } : {}),
});
const timestamp = (name: string): TableColumnOptions => ({
  name,
  type: 'datetime',
  precision: 3,
  default: 'CURRENT_TIMESTAMP(3)',
});

export class IndustrialBusiness1792886400000 implements MigrationInterface {
  name = 'IndustrialBusiness1792886400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'industrial_sessions',
        columns: [
          { ...varchar('id', 36), isPrimary: true },
          varchar('businessProjectId', 36),
          varchar('userId', 36),
          integer('version', '1'),
          { name: 'source', type: 'json' },
          { name: 'state', type: 'json' },
          timestamp('createdAt'),
          timestamp('updatedAt'),
        ],
        indices: [
          {
            name: 'ix_industrial_session_project_user',
            columnNames: ['businessProjectId', 'userId'],
          },
        ],
      }),
      true,
    );
    await queryRunner.createTable(
      new Table({
        name: 'industrial_tasks',
        columns: [
          { ...varchar('id', 36), isPrimary: true },
          varchar('businessProjectId', 36),
          varchar('originSessionId', 36),
          varchar('entityId', 255),
          varchar('sourceRef', 255),
          varchar('alarmId', 512, true),
          varchar('origin', 16),
          varchar('scenario', 32),
          varchar('businessDate', 10),
          varchar('configVersion', 255),
          varchar('policyVersion', 32),
          integer('generation'),
          varchar('status', 16),
          integer('version', '1'),
          varchar('title', 60),
          varchar('owner', 30),
          { name: 'dueAt', type: 'datetime', precision: 3 },
          varchar('note', 500),
          varchar('createdBy', 36),
          timestamp('createdAt'),
          timestamp('updatedAt'),
        ],
        indices: [
          {
            name: 'ix_industrial_task_entity',
            columnNames: [
              'businessProjectId',
              'originSessionId',
              'entityId',
              'status',
            ],
          },
          {
            name: 'ix_industrial_task_alarm',
            columnNames: [
              'businessProjectId',
              'originSessionId',
              'alarmId',
              'status',
            ],
          },
        ],
      }),
      true,
    );
    await queryRunner.createTable(
      new Table({
        name: 'industrial_business_events',
        columns: [
          { ...varchar('id', 36), isPrimary: true },
          varchar('businessProjectId', 36),
          varchar('sessionId', 36),
          varchar('userId', 36),
          { ...varchar('clientRequestId', 255), collation: 'utf8mb4_bin' },
          varchar('requestHash', 64),
          varchar('kind', 64),
          varchar('entityRef', 255, true),
          varchar('domain', 16),
          varchar('businessDate', 10),
          integer('generation'),
          integer('sessionVersion'),
          { name: 'logicalSeconds', type: 'double' },
          { name: 'payload', type: 'json' },
          { name: 'result', type: 'json' },
          timestamp('createdAt'),
        ],
        indices: [
          {
            name: 'uk_industrial_event_request',
            columnNames: ['businessProjectId', 'userId', 'clientRequestId'],
            isUnique: true,
          },
          {
            name: 'ix_industrial_event_scope',
            columnNames: [
              'businessProjectId',
              'sessionId',
              'kind',
              'entityRef',
              'generation',
            ],
          },
          {
            name: 'ix_industrial_event_history',
            columnNames: [
              'businessProjectId',
              'sessionId',
              'businessDate',
              'sessionVersion',
            ],
          },
        ],
      }),
      true,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('industrial_business_events');
    await queryRunner.dropTable('industrial_tasks');
    await queryRunner.dropTable('industrial_sessions');
  }
}
