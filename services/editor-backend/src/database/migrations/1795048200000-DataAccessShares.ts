import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class DataAccessShares1795048200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    const [sourceId] = await runner.query(
      "SELECT DATA_TYPE AS type, CHARACTER_MAXIMUM_LENGTH AS length, CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'data_access' AND COLUMN_NAME = 'id'",
    );
    if (
      !sourceId ||
      sourceId.type !== 'varchar' ||
      Number(sourceId.length) !== 36 ||
      !sourceId.charset ||
      !sourceId.collation
    ) {
      throw new Error('无法确认数据接入主键的字符集与排序规则');
    }
    await runner.createTable(
      new Table({
        name: 'data_access_shares',
        columns: [
          { name: 'id', type: 'varchar', length: '36', isPrimary: true },
          {
            name: 'sourceId',
            type: 'varchar',
            length: '36',
            charset: sourceId.charset,
            collation: sourceId.collation,
          },
          { name: 'targetType', type: 'varchar', length: '10' },
          { name: 'targetId', type: 'varchar', length: '36' },
          { name: 'createdBy', type: 'varchar', length: '36' },
          { name: 'status', type: 'tinyint', default: '1' },
          { name: 'remark', type: 'varchar', length: '500', isNullable: true },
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
        indices: [
          {
            name: 'UQ_data_access_shares_target',
            columnNames: ['sourceId', 'targetType', 'targetId'],
            isUnique: true,
          },
          {
            name: 'IDX_data_access_shares_grantee',
            columnNames: ['targetType', 'targetId', 'status'],
          },
        ],
        foreignKeys: [
          {
            name: 'FK_data_access_shares_source',
            columnNames: ['sourceId'],
            referencedTableName: 'data_access',
            referencedColumnNames: ['id'],
            onDelete: 'CASCADE',
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner) {
    await runner.dropTable('data_access_shares');
  }
}
