import { MigrationInterface, QueryRunner, TableColumn, TableIndex } from 'typeorm';

export class HttpSourceGroups1793582400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.addColumn(
      'data_access_group',
      new TableColumn({
        name: 'httpSourceId',
        type: 'varchar',
        length: '36',
        isNullable: true,
        comment: 'HTTP来源ID',
      }),
    );
    await runner.createIndex(
      'data_access_group',
      new TableIndex({
        name: 'IDX_data_access_group_http_source',
        columnNames: ['httpSourceId'],
      }),
    );
  }

  async down(runner: QueryRunner) {
    await runner.dropIndex(
      'data_access_group',
      'IDX_data_access_group_http_source',
    );
    await runner.dropColumn('data_access_group', 'httpSourceId');
  }
}
