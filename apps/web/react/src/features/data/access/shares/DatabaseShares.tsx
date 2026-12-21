import type { DbSource } from '../../../../api/data-access';
import { SourceShares } from './SourceShares';

export function DatabaseShares({ source, actor, close }: { source: DbSource; actor: { id: string } | null; close: () => void }) {
    return <SourceShares kind="db" source={{ id: source.id, name: source.dbName }} actor={actor} close={close} />;
}
