import { MigrationInterface, QueryRunner, Table } from 'typeorm';

export class ProjectCreationRequests1795049100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(new Table({
      name: 'project_creation_requests',
      columns: [
        { name: 'userId', type: 'varchar', length: '36', isPrimary: true },
        { name: 'requestId', type: 'varchar', length: '36', isPrimary: true },
        { name: 'operation', type: 'varchar', length: '16' },
        { name: 'requestHash', type: 'char', length: '64' },
        { name: 'projectId', type: 'varchar', length: '36' },
        { name: 'createdAt', type: 'datetime', precision: 6, default: 'CURRENT_TIMESTAMP(6)' },
      ],
    }));
  }

  async down(runner: QueryRunner) {
    await runner.dropTable('project_creation_requests');
  }
}
