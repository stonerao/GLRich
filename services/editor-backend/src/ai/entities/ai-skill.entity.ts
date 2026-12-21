import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export type AISkillScope = 'system' | 'user';

@Entity('ai_skills')
@Index(['target', 'enabled'])
export class AiSkill {
  @PrimaryColumn({ type: 'varchar', length: 80 })
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 60, default: 'general' })
  target: string;

  @Column({ type: 'varchar', length: 20, default: 'user' })
  scope: AISkillScope;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'longtext' })
  systemPrompt: string;

  @Column({ type: 'json', nullable: true })
  outputRules: string[] | null;

  @Column({ type: 'tinyint', default: 1 })
  enabled: boolean;

  @Column({ type: 'varchar', length: 64, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
