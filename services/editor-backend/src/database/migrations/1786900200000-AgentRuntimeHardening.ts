import { MigrationInterface, QueryRunner } from 'typeorm';

/** 补齐租约与配额查询索引；兼容历史人工补列但漏建索引的数据库。 */
export class AgentRuntimeHardening1786900200000 implements MigrationInterface {
  name = 'AgentRuntimeHardening1786900200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await this.ensureIndex(
      queryRunner,
      'agent_steps',
      'uk_agent_steps_client_call',
      'UNIQUE INDEX `uk_agent_steps_client_call` (`clientCallId`)',
    );
    await this.ensureIndex(
      queryRunner,
      'agent_steps',
      'idx_agent_steps_client_lease',
      'INDEX `idx_agent_steps_client_lease` (`status`, `clientLeaseExpiresAt`)',
    );
    await this.ensureIndex(
      queryRunner,
      'agent_runs',
      'idx_agent_runs_user_status_created',
      'INDEX `idx_agent_runs_user_status_created` (`userId`, `status`, `createdAt`)',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await this.dropIndexIfPresent(
      queryRunner,
      'agent_runs',
      'idx_agent_runs_user_status_created',
    );
  }

  private async ensureIndex(
    queryRunner: QueryRunner,
    tableName: string,
    indexName: string,
    definition: string,
  ) {
    const table = await queryRunner.getTable(tableName);
    if (!table) throw new Error(`缺少 Agent 数据表：${tableName}`);
    if (table.indices.some((index) => index.name === indexName)) return;
    await queryRunner.query(`ALTER TABLE \`${tableName}\` ADD ${definition}`);
  }

  private async dropIndexIfPresent(
    queryRunner: QueryRunner,
    tableName: string,
    indexName: string,
  ) {
    const table = await queryRunner.getTable(tableName);
    if (!table?.indices.some((index) => index.name === indexName)) return;
    await queryRunner.query(
      `ALTER TABLE \`${tableName}\` DROP INDEX \`${indexName}\``,
    );
  }
}
