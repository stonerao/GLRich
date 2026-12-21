import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 建立 Harness 会话容器与消息日志表。
 *
 * 可重复执行：建表用 IF NOT EXISTS，索引与外键先查 `getTable` 再补，
 * 兼容"表已手工建过但漏了索引"的库。原因是 database-options 里
 * `migrationsTransactionMode: 'all'` 会把待执行迁移包进同一事务，
 * 任何一步抛错都会卡住整批，因此必须容忍重复执行。
 */
export class AgentConversationMessageLog1789171200000 implements MigrationInterface {
  name = 'AgentConversationMessageLog1789171200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS \`agent_conversations\` (
        \`id\` varchar(36) NOT NULL,
        \`userId\` varchar(36) NOT NULL,
        \`projectId\` varchar(36) NULL,
        \`title\` varchar(255) NOT NULL DEFAULT '新对话',
        \`metadataJson\` json NULL,
        \`messageSeq\` bigint UNSIGNED NOT NULL DEFAULT '0',
        \`revision\` int UNSIGNED NOT NULL DEFAULT '1',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );

    await queryRunner.query(
      `CREATE TABLE IF NOT EXISTS \`agent_messages\` (
        \`id\` varchar(36) NOT NULL,
        \`conversationId\` varchar(36) NOT NULL,
        \`runId\` varchar(36) NULL,
        \`seq\` bigint UNSIGNED NOT NULL,
        \`role\` varchar(20) NOT NULL,
        \`content\` longtext NULL,
        \`parts\` json NULL,
        \`toolCalls\` json NULL,
        \`toolCallId\` varchar(64) NULL,
        \`reasoningContent\` longtext NULL,
        \`finishReason\` varchar(32) NULL,
        \`usage\` json NULL,
        \`attachmentIds\` json NULL,
        \`idempotencyKey\` varchar(128) NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );

    await this.ensureIndex(
      queryRunner,
      'agent_conversations',
      'idx_agent_conversations_user_updated',
      'INDEX `idx_agent_conversations_user_updated` (`userId`, `updatedAt`)',
    );
    await this.ensureIndex(
      queryRunner,
      'agent_conversations',
      'idx_agent_conversations_project',
      'INDEX `idx_agent_conversations_project` (`projectId`, `updatedAt`)',
    );
    await this.ensureIndex(
      queryRunner,
      'agent_messages',
      'uk_agent_messages_conversation_seq',
      'UNIQUE INDEX `uk_agent_messages_conversation_seq` (`conversationId`, `seq`)',
    );
    await this.ensureIndex(
      queryRunner,
      'agent_messages',
      'uk_agent_messages_idempotency',
      'UNIQUE INDEX `uk_agent_messages_idempotency` (`idempotencyKey`)',
    );
    await this.ensureIndex(
      queryRunner,
      'agent_messages',
      'idx_agent_messages_run_created',
      'INDEX `idx_agent_messages_run_created` (`runId`, `createdAt`)',
    );
    await this.ensureForeignKey(
      queryRunner,
      'agent_messages',
      'fk_agent_messages_conversation',
      'CONSTRAINT `fk_agent_messages_conversation` FOREIGN KEY (`conversationId`) REFERENCES `agent_conversations` (`id`) ON DELETE CASCADE',
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 先删子表，避免外键阻止删除父表。
    await queryRunner.query('DROP TABLE IF EXISTS `agent_messages`');
    await queryRunner.query('DROP TABLE IF EXISTS `agent_conversations`');
  }

  private async ensureIndex(
    queryRunner: QueryRunner,
    tableName: string,
    indexName: string,
    definition: string,
  ) {
    const table = await queryRunner.getTable(tableName);
    if (!table) throw new Error(`缺少 Harness 数据表：${tableName}`);
    if (table.indices.some((index) => index.name === indexName)) return;
    await queryRunner.query(`ALTER TABLE \`${tableName}\` ADD ${definition}`);
  }

  private async ensureForeignKey(
    queryRunner: QueryRunner,
    tableName: string,
    constraintName: string,
    definition: string,
  ) {
    const table = await queryRunner.getTable(tableName);
    if (!table) throw new Error(`缺少 Harness 数据表：${tableName}`);
    if (table.foreignKeys.some((key) => key.name === constraintName)) return;
    await queryRunner.query(`ALTER TABLE \`${tableName}\` ADD ${definition}`);
  }
}
