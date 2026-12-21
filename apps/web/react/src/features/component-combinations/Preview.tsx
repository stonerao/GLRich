import { lazy, Suspense, useMemo } from 'react';
import { Spinner } from '@w3d/ui';
import { combinationDocument, normalizeDefinition } from './model';
import type { CombinationDefinition } from './api';

const ScreenCanvas = lazy(() => import('../../editors/screen/ScreenCanvas').then(module => ({ default: module.ScreenCanvas })));

export function CombinationPreview({ definition, name }: { definition: CombinationDefinition; name: string }) {
    const document = useMemo(() => combinationDocument(normalizeDefinition(definition), name), [definition, name]);
    return <div className="combination-preview" aria-label={'组合预览 ' + name}>
        <Suspense fallback={<Spinner showLabel label="加载组合预览" />}>
            <ScreenCanvas document={document} eventsEnabled={false} fitPadding={24} assetIdentity={{ contextKey: 'combination-preview:' + name }} />
        </Suspense>
    </div>;
}
