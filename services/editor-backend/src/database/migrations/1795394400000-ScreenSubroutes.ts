import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ScreenSubroutes1795394400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE project_release_pages ADD COLUMN parentPageUid varchar(64) NULL, ADD COLUMN defaultChildPageUid varchar(64) NULL');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE project_release_pages DROP COLUMN defaultChildPageUid, DROP COLUMN parentPageUid');
  }
}
