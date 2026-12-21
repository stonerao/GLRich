import { useState } from 'react';
import { Button } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { testSavedDatabase } from '../../../api/data-access';
import { assertActor } from '../../organization/authority';
import { useAction } from '../useResource';

export function DatabaseTest({ id }: { id: string }) {
    const [actor] = useState(readToken), [message, setMessage] = useState(''), action = useAction();
    const test = () => {
        setMessage('');
        void action.run(async () => {
            assertActor(actor, Boolean(actor));
            const result = await testSavedDatabase(id);
            assertActor(actor, Boolean(actor));
            return result;
        }, result => setMessage(result.message));
    };
    return <div className="access-database-test">
        <Button size="sm" disabled={action.busy} loading={action.busy} onClick={test}>测试已保存连接</Button>
        {message && <p role="status" className="muted">{message}</p>}
        {action.error && <p role="alert" className="form-error">{action.error}</p>}
    </div>;
}
