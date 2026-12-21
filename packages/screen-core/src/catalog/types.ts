export interface ComponentMetadata {
    key: string;
    chartKey: string;
    conKey: string;
    title: string;
    aliases?: string[];
    package: string;
    category: string;
    categoryName: string;
    chartFrame?: string;
    image?: string;
    disabled?: boolean;
    [field: string]: unknown;
}

export interface ComponentCatalogEntry {
    metadata: ComponentMetadata;
    implementation: string;
    visibility: 'public' | 'internal' | 'deprecated';
    capability?: Record<string, unknown>;
}

export interface ComponentCatalogDefinition {
    schemaVersion: number;
    categories: { keyName: string; [field: string]: unknown }[];
    entries: ComponentCatalogEntry[];
}
