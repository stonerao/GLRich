import type { MigrationInterface, QueryRunner } from 'typeorm';

const tables = ['data_access', 'data_models'];
const identifier = 'varchar(36) CHARACTER SET ascii COLLATE ascii_bin';

export class DatasetCategories1795394600000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    // MySQL 的 DDL 会隐式提交，允许从已经建好的表或列继续执行。
    await runner.query(`CREATE TABLE IF NOT EXISTS dataset_categories (
      id ${identifier} NOT NULL PRIMARY KEY,
      parentId ${identifier} NULL,
      name varchar(100) NOT NULL,
      UNIQUE KEY uq_dataset_category_sibling (parentId, name),
      CONSTRAINT fk_dataset_category_parent FOREIGN KEY (parentId) REFERENCES dataset_categories(id)
    ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4`);
    await runner.query(
      "INSERT IGNORE INTO dataset_categories (id, parentId, name) VALUES ('00000000-0000-0000-0000-000000000000', NULL, '')",
    );
    for (const table of tables) {
      if (!(await runner.hasColumn(table, 'categoryId'))) {
        await runner.query(`ALTER TABLE ${table} ADD categoryId ${identifier} NULL,
          ADD CONSTRAINT fk_${table}_category FOREIGN KEY (categoryId) REFERENCES dataset_categories(id)`);
      }
    }
  }

  async down(runner: QueryRunner) {
    for (const table of tables) {
      await runner.query(
        `ALTER TABLE ${table} DROP FOREIGN KEY fk_${table}_category, DROP COLUMN categoryId`,
      );
    }
    await runner.query('DROP TABLE dataset_categories');
  }
}
