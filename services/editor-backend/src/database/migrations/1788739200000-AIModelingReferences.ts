import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AIModelingReferences1788739200000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ai_modeling_jobs'))) return;
    const table = await queryRunner.getTable('ai_modeling_jobs');
    if (table?.findColumnByName('attachmentIds')) return;
    await queryRunner.addColumn(
      'ai_modeling_jobs',
      new TableColumn({
        name: 'attachmentIds',
        type: 'json',
        isNullable: true,
      }),
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await queryRunner.hasTable('ai_modeling_jobs'))) return;
    const table = await queryRunner.getTable('ai_modeling_jobs');
    if (table?.findColumnByName('attachmentIds')) {
      await queryRunner.dropColumn('ai_modeling_jobs', 'attachmentIds');
    }
  }
}
