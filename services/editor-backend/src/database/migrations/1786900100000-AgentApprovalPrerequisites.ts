import { MigrationInterface, QueryRunner } from 'typeorm';

/** 为计划审批和客户端工具幂等回执补充不可变关联字段。 */
export class AgentApprovalPrerequisites1786900100000
  implements MigrationInterface
{
  name = 'AgentApprovalPrerequisites1786900100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const requiredColumns: Array<[string, string]> = [
      ['agent_runs', 'planHash'],
      ['agent_runs', 'approvedPlanHash'],
      ['agent_runs', 'approvedAt'],
      ['agent_steps', 'executionTarget'],
      ['agent_steps', 'clientCallId'],
      ['agent_steps', 'clientLeaseOwner'],
      ['agent_steps', 'clientLeaseExpiresAt'],
    ];
    const existingColumns = await Promise.all(
      requiredColumns.map(([table, column]) =>
        queryRunner.hasColumn(table, column),
      ),
    );
    const existingCount = existingColumns.filter(Boolean).length;
    if (existingCount === requiredColumns.length) return;
    if (existingCount > 0) {
      const missingColumns = requiredColumns
        .filter((_, index) => !existingColumns[index])
        .map(([table, column]) => `${table}.${column}`);
      throw new Error(
        `检测到不完整的 Agent 审批字段，拒绝继续迁移；缺少：${missingColumns.join(', ')}`,
      );
    }
    await queryRunner.query(
      `ALTER TABLE \`agent_runs\`
        ADD \`planHash\` char(64) NULL AFTER \`planJson\`,
        ADD \`approvedPlanHash\` char(64) NULL AFTER \`planHash\`,
        ADD \`approvedAt\` datetime NULL AFTER \`approvedPlanHash\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_steps\`
        ADD \`executionTarget\` varchar(16) NOT NULL DEFAULT 'client' AFTER \`requiresConfirmation\`,
        ADD \`clientCallId\` varchar(36) NULL AFTER \`executionTarget\`,
        ADD \`clientLeaseOwner\` varchar(36) NULL AFTER \`clientCallId\`,
        ADD \`clientLeaseExpiresAt\` datetime NULL AFTER \`clientLeaseOwner\`,
        ADD UNIQUE INDEX \`uk_agent_steps_client_call\` (\`clientCallId\`),
        ADD INDEX \`idx_agent_steps_client_lease\` (\`status\`, \`clientLeaseExpiresAt\`)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE \`agent_steps\`
        DROP INDEX \`idx_agent_steps_client_lease\`,
        DROP INDEX \`uk_agent_steps_client_call\`,
        DROP COLUMN \`clientLeaseExpiresAt\`,
        DROP COLUMN \`clientLeaseOwner\`,
        DROP COLUMN \`clientCallId\`,
        DROP COLUMN \`executionTarget\``,
    );
    await queryRunner.query(
      `ALTER TABLE \`agent_runs\`
        DROP COLUMN \`approvedAt\`,
        DROP COLUMN \`approvedPlanHash\`,
        DROP COLUMN \`planHash\``,
    );
  }
}
