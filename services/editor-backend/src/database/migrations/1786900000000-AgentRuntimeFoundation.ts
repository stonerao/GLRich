import { MigrationInterface, QueryRunner } from 'typeorm';

/** 为统一 Agent 增加可恢复运行时和项目草稿乐观锁。 */
export class AgentRuntimeFoundation1786900000000 implements MigrationInterface {
  name = 'AgentRuntimeFoundation1786900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const agentTables = [
      'agent_runs',
      'agent_steps',
      'agent_attachments',
      'agent_events',
      'agent_outbox',
      'agent_snapshots',
    ];
    const existingAgentTables = await Promise.all(
      agentTables.map((table) => queryRunner.hasTable(table)),
    );
    const existingAgentCount = existingAgentTables.filter(Boolean).length;
    if (existingAgentCount > 0 && existingAgentCount < agentTables.length) {
      const missingTables = agentTables.filter(
        (_, index) => !existingAgentTables[index],
      );
      throw new Error(
        `检测到不完整的 Agent Runtime，拒绝继续迁移；缺少表：${missingTables.join(', ')}`,
      );
    }
    if (!(await queryRunner.hasColumn('projects', 'draftRevision'))) {
      await queryRunner.query(
        `ALTER TABLE \`projects\` ADD \`draftRevision\` int UNSIGNED NOT NULL DEFAULT '1' AFTER \`draftUpdatedAt\``,
      );
    }
    if (existingAgentCount === agentTables.length) return;
    await queryRunner.query(
      `CREATE TABLE \`agent_runs\` (
        \`id\` varchar(36) NOT NULL,
        \`userId\` varchar(36) NOT NULL,
        \`projectId\` varchar(36) NULL,
        \`conversationId\` varchar(36) NULL,
        \`pageUid\` varchar(64) NULL,
        \`clientRequestId\` varchar(128) NOT NULL,
        \`requestHash\` char(64) NOT NULL,
        \`inputText\` longtext NOT NULL,
        \`scope\` varchar(32) NOT NULL,
        \`baseRevision\` varchar(128) NULL,
        \`contextJson\` json NULL,
        \`planJson\` json NULL,
        \`status\` varchar(32) NOT NULL DEFAULT 'CREATED',
        \`eventSeq\` bigint UNSIGNED NOT NULL DEFAULT '0',
        \`resultSummary\` text NULL,
        \`errorCode\` varchar(64) NULL,
        \`errorMessage\` text NULL,
        \`startedAt\` datetime NULL,
        \`completedAt\` datetime NULL,
        \`revision\` int UNSIGNED NOT NULL DEFAULT '1',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`uk_agent_runs_user_client_request\` (\`userId\`, \`clientRequestId\`),
        INDEX \`idx_agent_runs_project_status\` (\`projectId\`, \`status\`),
        INDEX \`idx_agent_runs_conversation_created\` (\`conversationId\`, \`createdAt\`),
        INDEX \`idx_agent_runs_user_updated\` (\`userId\`, \`updatedAt\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`agent_steps\` (
        \`id\` varchar(36) NOT NULL,
        \`runId\` varchar(36) NOT NULL,
        \`position\` int UNSIGNED NOT NULL,
        \`planStepKey\` varchar(128) NOT NULL,
        \`idempotencyKey\` varchar(128) NOT NULL,
        \`toolName\` varchar(128) NOT NULL,
        \`riskLevel\` varchar(24) NOT NULL,
        \`requiresConfirmation\` tinyint NOT NULL DEFAULT '0',
        \`targetType\` varchar(32) NULL,
        \`targetId\` varchar(128) NULL,
        \`baseRevision\` varchar(128) NULL,
        \`inputJson\` json NOT NULL,
        \`resultJson\` json NULL,
        \`status\` varchar(32) NOT NULL DEFAULT 'PENDING',
        \`errorCode\` varchar(64) NULL,
        \`errorMessage\` text NULL,
        \`startedAt\` datetime NULL,
        \`completedAt\` datetime NULL,
        \`revision\` int UNSIGNED NOT NULL DEFAULT '1',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`uk_agent_steps_run_position\` (\`runId\`, \`position\`),
        UNIQUE INDEX \`uk_agent_steps_run_idempotency\` (\`runId\`, \`idempotencyKey\`),
        INDEX \`idx_agent_steps_run_status\` (\`runId\`, \`status\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`agent_attachments\` (
        \`id\` varchar(36) NOT NULL,
        \`userId\` varchar(36) NOT NULL,
        \`projectId\` varchar(36) NULL,
        \`conversationId\` varchar(36) NULL,
        \`runId\` varchar(36) NULL,
        \`originalName\` varchar(128) NOT NULL,
        \`extension\` varchar(16) NOT NULL,
        \`mimeType\` varchar(100) NOT NULL,
        \`fileType\` varchar(24) NOT NULL,
        \`fileSize\` int UNSIGNED NOT NULL,
        \`sha256\` char(64) NOT NULL,
        \`storageKey\` varchar(255) NOT NULL,
        \`extractedText\` longtext NULL,
        \`parseError\` text NULL,
        \`parserVersion\` varchar(32) NULL,
        \`status\` varchar(24) NOT NULL DEFAULT 'STORED',
        \`revision\` int UNSIGNED NOT NULL DEFAULT '1',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`uk_agent_attachments_storage_key\` (\`storageKey\`),
        INDEX \`idx_agent_attachments_owner_created\` (\`userId\`, \`createdAt\`),
        INDEX \`idx_agent_attachments_run\` (\`runId\`),
        INDEX \`idx_agent_attachments_project\` (\`projectId\`),
        INDEX \`idx_agent_attachments_sha256\` (\`sha256\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`agent_events\` (
        \`id\` varchar(36) NOT NULL,
        \`runId\` varchar(36) NOT NULL,
        \`stepId\` varchar(36) NULL,
        \`eventSeq\` bigint UNSIGNED NOT NULL,
        \`eventType\` varchar(48) NOT NULL,
        \`payloadJson\` json NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`uk_agent_events_run_seq\` (\`runId\`, \`eventSeq\`),
        INDEX \`idx_agent_events_run_created\` (\`runId\`, \`createdAt\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`agent_outbox\` (
        \`id\` varchar(36) NOT NULL,
        \`runId\` varchar(36) NOT NULL,
        \`eventId\` varchar(36) NOT NULL,
        \`idempotencyKey\` varchar(160) NOT NULL,
        \`topic\` varchar(100) NOT NULL DEFAULT 'agent.run.events',
        \`eventType\` varchar(48) NOT NULL,
        \`payloadJson\` json NOT NULL,
        \`status\` varchar(24) NOT NULL DEFAULT 'PENDING',
        \`attempts\` int UNSIGNED NOT NULL DEFAULT '0',
        \`availableAt\` datetime NOT NULL,
        \`lockOwner\` varchar(128) NULL,
        \`lockedAt\` datetime NULL,
        \`publishedAt\` datetime NULL,
        \`lastError\` text NULL,
        \`revision\` int UNSIGNED NOT NULL DEFAULT '1',
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`updatedAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`uk_agent_outbox_event\` (\`eventId\`),
        UNIQUE INDEX \`uk_agent_outbox_idempotency\` (\`idempotencyKey\`),
        INDEX \`idx_agent_outbox_delivery\` (\`status\`, \`availableAt\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `CREATE TABLE \`agent_snapshots\` (
        \`id\` varchar(36) NOT NULL,
        \`runId\` varchar(36) NOT NULL,
        \`stepId\` varchar(36) NULL,
        \`snapshotKey\` varchar(128) NOT NULL,
        \`kind\` varchar(24) NOT NULL,
        \`projectId\` varchar(36) NULL,
        \`pageUid\` varchar(64) NULL,
        \`targetType\` varchar(32) NOT NULL,
        \`targetId\` varchar(128) NOT NULL,
        \`sourceRevision\` varchar(128) NULL,
        \`schemaVersion\` int UNSIGNED NOT NULL DEFAULT '1',
        \`checksum\` char(64) NOT NULL,
        \`contentJson\` longtext NOT NULL,
        \`createdAt\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        UNIQUE INDEX \`uk_agent_snapshots_run_key\` (\`runId\`, \`snapshotKey\`),
        INDEX \`idx_agent_snapshots_project_page\` (\`projectId\`, \`pageUid\`),
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB`,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_steps\` ADD CONSTRAINT \`fk_agent_steps_run\` FOREIGN KEY (\`runId\`) REFERENCES \`agent_runs\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_events\` ADD CONSTRAINT \`fk_agent_events_run\` FOREIGN KEY (\`runId\`) REFERENCES \`agent_runs\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_snapshots\` ADD CONSTRAINT \`fk_agent_snapshots_run\` FOREIGN KEY (\`runId\`) REFERENCES \`agent_runs\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_attachments\` ADD CONSTRAINT \`fk_agent_attachments_run\` FOREIGN KEY (\`runId\`) REFERENCES \`agent_runs\`(\`id\`) ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`agent_attachments\` DROP FOREIGN KEY \`fk_agent_attachments_run\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_snapshots\` DROP FOREIGN KEY \`fk_agent_snapshots_run\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_events\` DROP FOREIGN KEY \`fk_agent_events_run\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_steps\` DROP FOREIGN KEY \`fk_agent_steps_run\``,
    );
    await queryRunner.query(`DROP TABLE \`agent_snapshots\``);
    await queryRunner.query(`DROP TABLE \`agent_attachments\``);
    await queryRunner.query(`DROP TABLE \`agent_outbox\``);
    await queryRunner.query(`DROP TABLE \`agent_events\``);
    await queryRunner.query(`DROP TABLE \`agent_steps\``);
    await queryRunner.query(`DROP TABLE \`agent_runs\``);
    await queryRunner.query(
      `ALTER TABLE \`projects\` DROP COLUMN \`draftRevision\``,
    );
  }
}
