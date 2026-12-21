import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveBuiltinProjectTemplates1795392700000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM project_templates WHERE source = 'BUILTIN'",
    );
  }

  async down(): Promise<void> {
    // 模板记录不随迁移回滚恢复。旧版应用启动时会从内置目录重新安装。
  }
}
