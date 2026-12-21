import { useId, useState } from 'react';
import { Button, Textarea } from '@w3d/ui';
import type { AgentPlan, AgentClarificationReply } from '../../../api/agent/types';

export function ClarificationForm({ question, disabled, onAnswer }: {
    question: NonNullable<AgentPlan['clarification']>;
    disabled: boolean;
    onAnswer: (answer: Omit<AgentClarificationReply, 'runId'>) => void;
}) {
    const id = useId();
    const [option, setOption] = useState<string | null>(null);
    const [detail, setDetail] = useState('');
    const showDetail = question.options.length === 0 || option === '';
    const text = showDetail ? detail.trim() : '';
    const canSubmit = !disabled && Boolean(option || text);

    function answer() {
        if (canSubmit) onAnswer({ option: option || undefined, detail: text || undefined });
    }

    return <form className="react-agent-clarification" onSubmit={event => { event.preventDefault(); answer(); }}>
        <fieldset disabled={disabled}>
            <legend>{question.question}</legend>
            {question.options.length > 0 && <div className="react-agent-clarification-options">
                {question.options.map(choice => <label key={choice}>
                    <input type="radio" name={id + '-option'} checked={choice === option} onChange={() => setOption(choice)} />
                    <span>{choice}</span>
                </label>)}
                <label><input type="radio" name={id + '-option'} checked={option === ''} onChange={() => setOption('')} /><span>自行填写</span></label>
            </div>}
            {showDetail && <>
                <label htmlFor={id}>{question.inputLabel}</label>
                <Textarea id={id} rows={2} maxLength={1200} value={detail} onChange={event => setDetail(event.target.value)} />
            </>}
            <div className="react-agent-clarification-actions"><Button type="submit" size="sm" variant="primary" disabled={!canSubmit}>提交回答</Button></div>
        </fieldset>
    </form>;
}
