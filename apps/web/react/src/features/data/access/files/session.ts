import { assertActor } from '../../../organization/authority';

export async function fileAccountRequest<T>(actor: string, request: () => Promise<T>): Promise<T> {
    assertActor(actor, true);
    const result = await request();
    assertActor(actor, true);
    return result;
}
