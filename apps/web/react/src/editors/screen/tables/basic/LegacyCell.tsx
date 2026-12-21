import { useRef, type ComponentPropsWithoutRef } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { useTableNativeEvents } from './native-events';
import { useTableNativeStyle } from './native-style';

export function LegacyCell({ attributes, style, ...props }: ComponentPropsWithoutRef<'td'> & { attributes: DataRecord }) {
    const element = useRef<HTMLTableCellElement>(null);
    useTableNativeEvents(element, attributes);
    useTableNativeStyle(element, [style, attributes.style]);
    return <td {...props} ref={element} />;
}
