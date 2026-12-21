export interface ApiRequestParameter {
    name: string;
    location: 'path' | 'query' | 'header' | 'cookie' | 'form' | 'json' | 'body';
    type: string;
    required: boolean;
    description: string;
    defaultValue?: string | number | boolean;
    sensitive?: boolean;
}

export const apiRequestParameterKey = ({ location, name }: Pick<ApiRequestParameter, 'location' | 'name'>) =>
    location + ':' + (location === 'header' ? name.toLowerCase() : name);
