import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectAssetReservations1795392300000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    const [projectId] = await runner.query(
      "SELECT CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation FROM information_schema.COLUMNS " +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'id'",
    ) as Array<{ charset: string; collation: string }>;
    // 已有工程库的 projects 排序规则可能与数据库默认值不同。
    if (!projectId || !/^[a-z0-9_]+$/i.test(projectId.charset) || !/^[a-z0-9_]+$/i.test(projectId.collation)) {
      throw new Error('无法确定 projects.id 的字符集和排序规则');
    }
    await runner.query(
      'CREATE TABLE project_asset_reservations (' +
        'id CHAR(36) NOT NULL PRIMARY KEY, ' +
        `projectId VARCHAR(36) CHARACTER SET ${projectId.charset} COLLATE ${projectId.collation} NOT NULL, ` +
        'bytes BIGINT UNSIGNED NOT NULL, expiresAt DATETIME(3) NOT NULL, ' +
        'INDEX idx_asset_reservation_expiry (projectId, expiresAt), ' +
        'CONSTRAINT fk_asset_reservation_project FOREIGN KEY (projectId) REFERENCES projects(id) ON DELETE CASCADE' +
        ') ENGINE=InnoDB',
    );
    await runner.query('CREATE INDEX idx_models_project_assets ON models (scope, projectId)');
    await runner.query('CREATE INDEX idx_resources_project_assets ON resources (scope, projectId)');
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP INDEX idx_resources_project_assets ON resources');
    await runner.query('DROP INDEX idx_models_project_assets ON models');
    await runner.query('DROP TABLE project_asset_reservations');
  }
}
