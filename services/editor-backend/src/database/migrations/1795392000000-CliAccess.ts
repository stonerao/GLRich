import { MigrationInterface, QueryRunner, Table, type TableColumnOptions } from 'typeorm';

const id = (name: string, isPrimary = false): TableColumnOptions => ({
  name, type: 'varchar', length: '36', isPrimary,
});
const date = (name: string, isNullable = false): TableColumnOptions => ({
  name, type: 'datetime', precision: 6, isNullable,
});
const createdAt = () => ({ ...date('createdAt'), default: 'CURRENT_TIMESTAMP(6)' });

export class CliAccess1795392000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(new Table({
      name: 'cli_credentials',
      columns: [
        id('id', true), id('familyId'), id('userId'),
        { name: 'name', type: 'varchar', length: '80' },
        { name: 'digest', type: 'char', length: '64' },
        { name: 'hint', type: 'varchar', length: '8' },
        { name: 'projectIds', type: 'json' },
        { name: 'scopes', type: 'json' },
        date('expiresAt'), date('revokedAt', true), createdAt(),
      ],
      indices: [{ name: 'IDX_cli_credentials_user', columnNames: ['userId'] }],
    }));
    await runner.createTable(new Table({
      name: 'cli_draft_plans',
      columns: [
        id('id', true), id('keyId'), id('projectId'), id('pageUid'),
        { name: 'baseRevision', type: 'int', unsigned: true },
        { name: 'changes', type: 'json' },
        date('expiresAt'),
      ],
      indices: [{ name: 'IDX_cli_draft_plans_expiry', columnNames: ['expiresAt'] }],
    }));
    await runner.createTable(new Table({
      name: 'cli_operations',
      columns: [
        id('familyId', true), id('operationId', true), id('keyId'), id('planId'),
        { name: 'receipt', type: 'json' }, createdAt(),
      ],
      indices: [{ name: 'UQ_cli_operations_plan', columnNames: ['planId'], isUnique: true }],
    }));
  }

  async down(runner: QueryRunner) {
    await runner.dropTable('cli_operations');
    await runner.dropTable('cli_draft_plans');
    await runner.dropTable('cli_credentials');
  }
}
