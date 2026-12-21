import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class HttpSources1793570400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(
      new Table({
        name: 'http_sources',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          { name: 'ownerId', type: 'varchar', length: '36' },
          { name: 'sourceName', type: 'varchar', length: '100' },
          { name: 'remark', type: 'text', isNullable: true },
          { name: 'status', type: 'int', default: '1' },
          { name: 'revision', type: 'int', default: '1' },
          { name: 'authConfig', type: 'json', isNullable: true },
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
        ],
        indices: [{ name: 'IDX_http_sources_owner', columnNames: ['ownerId'] }],
      }),
    );
  }
  async down(runner: QueryRunner) {
    await runner.dropTable('http_sources');
  }
}
