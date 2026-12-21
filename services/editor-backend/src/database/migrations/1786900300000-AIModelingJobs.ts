import { MigrationInterface, QueryRunner } from 'typeorm';

/** AI建模任务与生成产物的持久化表。 */
export class AIModelingJobs1786900300000 implements MigrationInterface {
  name = 'AIModelingJobs1786900300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('ai_modeling_jobs')) return;

    await queryRunner.query(
      `CREATE TABLE \`ai_modeling_jobs\` (\`id\` varchar(36) NOT NULL, \`userId\` varchar(36) NOT NULL, \`projectId\` varchar(255) NOT NULL, \`clientRequestId\` varchar(36) NOT NULL, \`name\` varchar(120) NULL, \`prompt\` text NOT NULL, \`constraints\` json NULL, \`plan\` json NULL, \`planSummary\` text NULL, \`planHash\` varchar(64) NULL, \`status\` varchar(40) NOT NULL DEFAULT 'planning', \`stage\` varchar(80) NOT NULL DEFAULT '需求分析', \`progress\` int NOT NULL DEFAULT 0, \`iteration\` int NOT NULL DEFAULT 1, \`workerTaskId\` varchar(64) NULL, \`artifacts\` json NULL, \`metrics\` json NULL, \`errorCode\` varchar(64) NULL, \`errorMessage\` text NULL, \`savedModelId\` varchar(32) NULL, \`startedAt\` datetime NULL, \`finishedAt\` datetime NULL, \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), UNIQUE INDEX \`uk_ai_modeling_jobs_client_request\` (\`userId\`, \`clientRequestId\`), INDEX \`idx_ai_modeling_jobs_project\` (\`projectId\`, \`status\`, \`updatedAt\`), INDEX \`idx_ai_modeling_jobs_user\` (\`userId\`, \`updatedAt\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable('ai_modeling_jobs')) {
      await queryRunner.query('DROP TABLE `ai_modeling_jobs`');
    }
  }
}
