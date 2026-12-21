import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { CustomComponent } from './custom-component.entity';

@Entity('custom_component_versions')
@Index(['componentId', 'version'], { unique: true })
export class CustomComponentVersion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 36 })
  componentId: string;

  @ManyToOne(() => CustomComponent, (component) => component.versions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'componentId' })
  component: CustomComponent;

  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'longtext' })
  template: string;

  @Column({ type: 'longtext' })
  script: string;

  @Column({ type: 'longtext' })
  style: string;

  @Column({ type: 'json', nullable: true })
  manifest: Record<string, any> | null;

  @Column({ type: 'longtext', nullable: true })
  previewImage: string | null;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
