import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    ManyToOne,
    JoinColumn,
} from 'typeorm';
import { Conversation } from './conversation.entity';

/**
 * 消息角色类型
 */
export type MessageRole = 'system' | 'user' | 'assistant';

/**
 * 消息实体
 * 存储对话中的单条消息
 */
@Entity('messages')
export class Message {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'conversation_id' })
    conversationId: string;

    @ManyToOne(() => Conversation, (conversation) => conversation.messages, {
        onDelete: 'CASCADE',
    })
    @JoinColumn({ name: 'conversation_id' })
    conversation: Conversation;

    @Column({ length: 20 })
    role: MessageRole;

    @Column({ type: 'text' })
    content: string;

    @Column({ type: 'json', nullable: true })
    context: {
        components?: Array<{
            id: string;
            name: string;
            type: string;
        }>;
        selectedComponentId?: string;
    };

    @Column({ type: 'json', nullable: true })
    metadata: {
        model?: string;
        tokens?: number;
        latency?: number;
    };

    @CreateDateColumn({ name: 'created_at' })
    createdAt: Date;
}
