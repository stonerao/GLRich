import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

export class ModelUploads1791244800000 implements MigrationInterface {
  name = 'ModelUploads1791244800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(
      new Table({
        name: 'model_uploads',
        columns: [
          { name: 'id', type: 'varchar', length: '32', isPrimary: true },
          { name: 'userId', type: 'varchar', length: '255' },
          { name: 'clientUploadId', type: 'varchar', length: '36' },
          { name: 'fingerprint', type: 'varchar', length: '64' },
          { name: 'status', type: 'varchar', length: '16' },
          {
            name: 'leaseToken',
            type: 'varchar',
            length: '32',
            isNullable: true,
          },
          { name: 'leaseExpiresAt', type: 'datetime', isNullable: true },
          { name: 'target', type: 'json' },
          { name: 'createdAt', type: 'datetime' },
          { name: 'updatedAt', type: 'datetime' },
        ],
        indices: [
          new TableIndex({
            name: 'uk_model_upload_user_request',
            columnNames: ['userId', 'clientUploadId'],
            isUnique: true,
          }),
        ],
      }),
      true,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('model_uploads');
  }
}
