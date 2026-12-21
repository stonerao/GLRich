import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

/**
 * AI建模任务不再强制绑定项目：未选择项目时产物保存到公共资源。
 * 因此 ai_modeling_jobs.projectId 需要允许为空。
 */
export class AIModelingPublicScope1789084800000 implements MigrationInterface {
  name = 'AIModelingPublicScope1789084800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ai_modeling_jobs'))) return;
    const table = await queryRunner.getTable('ai_modeling_jobs');
    const column = table?.findColumnByName('projectId');
    if (!column || column.isNullable) return;

    await queryRunner.changeColumn(
      'ai_modeling_jobs',
      'projectId',
      new TableColumn({
        name: 'projectId',
        type: 'varchar',
        length: '255',
        isNullable: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ai_modeling_jobs'))) return;
    const table = await queryRunner.getTable('ai_modeling_jobs');
    const column = table?.findColumnByName('projectId');
    if (!column || !column.isNullable) return;

    // 回滚为非空前，先把公共资源产物指向公共资源哨兵项目，避免丢失关联。
    await queryRunner.query(
      'UPDATE `ai_modeling_jobs` SET `projectId` = ? WHERE `projectId` IS NULL',
      ['__public__'],
    );
    await queryRunner.changeColumn(
      'ai_modeling_jobs',
      'projectId',
      new TableColumn({
        name: 'projectId',
        type: 'varchar',
        length: '255',
        isNullable: false,
      }),
    );
  }
}
