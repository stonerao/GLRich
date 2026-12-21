import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EditableAccessDatasets1795394500000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    const [accessId] = (await runner.query(
      'SELECT CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation FROM information_schema.COLUMNS ' +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'data_access' AND COLUMN_NAME = 'id'",
    )) as Array<{ charset: string; collation: string }>;
    if (!accessId || !/^[a-z0-9_]+$/i.test(accessId.charset) || !/^[a-z0-9_]+$/i.test(accessId.collation)) {
      throw new Error('无法确定 data_access.id 的字符集和排序规则');
    }
    await runner.query(`
      CREATE TABLE data_access_dataset (
        accessId varchar(36) CHARACTER SET ${accessId.charset} COLLATE ${accessId.collation} NOT NULL,
        primaryKey varchar(255) NOT NULL,
        revision int NOT NULL,
        baseRows json NOT NULL,
        edits json NOT NULL,
        refreshedAt datetime(3) NOT NULL,
        PRIMARY KEY (accessId),
        CONSTRAINT FK_access_dataset FOREIGN KEY (accessId)
          REFERENCES data_access(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
    await runner.query(`
      CREATE TABLE data_access_webhook (
        accessId varchar(36) CHARACTER SET ${accessId.charset} COLLATE ${accessId.collation} NOT NULL,
        nodeId varchar(100) NOT NULL,
        tokenHash char(64) NOT NULL,
        configurationHash char(64) NOT NULL,
        sample json NULL,
        receivedRows json NOT NULL,
        deliveries json NOT NULL,
        receivedAt datetime(3) NULL,
        PRIMARY KEY (accessId, nodeId),
        CONSTRAINT FK_access_webhook FOREIGN KEY (accessId)
          REFERENCES data_access(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE data_access_webhook');
    await runner.query('DROP TABLE data_access_dataset');
  }
}
