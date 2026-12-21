import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectPageArchive1795394700000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    const [{ version }] = (await runner.query('SELECT VERSION() AS version')) as {
      version: string;
    }[];
    const [major, minor, patch] = version.split(/[.-]/).map(Number);
    if (
      /mariadb/i.test(version) ||
      major < 8 ||
      (major === 8 && minor === 0 && patch < 23)
    ) {
      throw new Error('页面封存需要 MySQL 8.0.23 或以上版本');
    }
    // 发布时跨类型复用页面读取。封存后不能换类型绕过约束，也不能让缺失路径的 SQL NULL 通过 CHECK。
    await runner.query(`ALTER TABLE projects
      ADD COLUMN legacyPageArchive JSON NULL INVISIBLE,
      ADD CONSTRAINT ck_projects_archived_pages CHECK (
        legacyPageArchive IS NULL OR (
          projectType = '2d' AND
          COALESCE(JSON_TYPE(JSON_EXTRACT(config, '$.pages')) = 'ARRAY', FALSE)
        )
      )`);
  }

  async down(runner: QueryRunner): Promise<void> {
    // DDL 隐式提交。检查与移除约束之间禁止并发封存。
    await runner.query('LOCK TABLES projects WRITE');
    try {
      const archived = (await runner.query(
        'SELECT 1 FROM projects WHERE legacyPageArchive IS NOT NULL LIMIT 1',
      )) as unknown[];
      if (archived.length) {
        throw new Error('仍有封存项目，不能删除页面封存约束和记录');
      }
      await runner.query(`ALTER TABLE projects
        DROP CHECK ck_projects_archived_pages,
        DROP COLUMN legacyPageArchive`);
    } finally {
      await runner.query('UNLOCK TABLES');
    }
  }
}
