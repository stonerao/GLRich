import { builtinCombinationRecipes } from '@w3d/contracts/schemas';
import { buildBuiltinCombination } from '@w3d/screen-core/author-library';
import { createRegisteredComponent, type RegisteredScreenKey } from '../../../editors/screen/registry';

const previews = import.meta.glob<string>('./previews/*.png', { eager: true, import: 'default' });

export async function createBuiltinCombinations() {
    return builtinCombinationRecipes().map(recipe => ({
        ...buildBuiltinCombination(recipe, type => createRegisteredComponent(type as RegisteredScreenKey, crypto.randomUUID())),
        previewImage: previews['./previews/' + recipe.block.key + '.png'],
    }));
}
