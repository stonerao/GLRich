import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  IndustrialBusinessRuntime,
  IndustrialSessionState,
} from '@w3d/contracts/schemas';

export interface IndustrialSourceSnapshot {
  sourceSceneProjectId: string;
  sourceRevision: number | null;
  sourceReleaseId: string | null;
  businessReleaseId: string | null;
  pageUid: string | null;
  sceneInstanceId: string | null;
  sceneHash: string;
  scene: Record<string, unknown>;
  businessRuntime: IndustrialBusinessRuntime;
}

@Entity('industrial_sessions')
@Index('ix_industrial_session_project_user', ['businessProjectId', 'userId'])
export class IndustrialSession {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  businessProjectId: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'int', unsigned: true, default: 1 })
  version: number;

  @Column({ type: 'json' })
  source: IndustrialSourceSnapshot;

  @Column({ type: 'json' })
  state: IndustrialSessionState;

  @CreateDateColumn({ precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ precision: 3 })
  updatedAt: Date;
}

export type IndustrialRuntimeSession = Omit<IndustrialSession, 'source'> & {
  source: Pick<IndustrialSourceSnapshot, 'businessRuntime'>;
};
