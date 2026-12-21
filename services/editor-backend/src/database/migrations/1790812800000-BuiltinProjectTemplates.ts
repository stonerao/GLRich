import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableIndex,
} from 'typeorm';

export class BuiltinProjectTemplates1790812800000 implements MigrationInterface {
  name = 'BuiltinProjectTemplates1790812800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const columns = [
      new TableColumn({
        name: 'source',
        type: 'varchar',
        length: '16',
        default: "'USER'",
      }),
      new TableColumn({
        name: 'builtinKey',
        type: 'varchar',
        length: '100',
        isNullable: true,
      }),
      new TableColumn({ name: 'templateVersion', type: 'int', default: '1' }),
      new TableColumn({
        name: 'scenario',
        type: 'varchar',
        length: '100',
        isNullable: true,
      }),
      new TableColumn({
        name: 'visualStyle',
        type: 'varchar',
        length: '100',
        isNullable: true,
      }),
    ];
    for (const column of columns) {
      if (!(await queryRunner.hasColumn('project_templates', column.name))) {
        await queryRunner.addColumn('project_templates', column);
      }
    }
    const table = await queryRunner.getTable('project_templates');
    if (
      !table?.indices.some(
        (index) => index.name === 'uk_project_templates_builtin_key',
      )
    ) {
      await queryRunner.createIndex(
        'project_templates',
        new TableIndex({
          name: 'uk_project_templates_builtin_key',
          columnNames: ['builtinKey'],
          isUnique: true,
        }),
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex(
      'project_templates',
      'uk_project_templates_builtin_key',
    );
    for (const name of [
      'source',
      'builtinKey',
      'templateVersion',
      'scenario',
      'visualStyle',
    ]) {
      await queryRunner.dropColumn('project_templates', name);
    }
  }
}
