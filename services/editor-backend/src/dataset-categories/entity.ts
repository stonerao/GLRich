import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm';

export const categoryKey = {
  type: 'varchar',
  length: 36,
  charset: 'ascii',
  collation: 'ascii_bin',
} as const;
export const rootCategory = '00000000-0000-0000-0000-000000000000';

@Entity('dataset_categories')
@Index('uq_dataset_category_sibling', ['parentId', 'name'], { unique: true })
export class DatasetCategory {
  @PrimaryColumn(categoryKey) id: string;
  @ForeignKey(() => DatasetCategory, { name: 'fk_dataset_category_parent' })
  @Column({ ...categoryKey, nullable: true })
  parentId: string | null;
  @Column({ type: 'varchar', length: 100 }) name: string;
}
