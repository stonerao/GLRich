import { readAccessCookies, type ParameterEnvironment } from '../../../../api/data-access-parameters';
export { controlValue, resolveAccessParameters } from '../../../../api/data-access-parameters';

export function browserParameterEnvironment(): ParameterEnvironment {
    return { location: new URL(window.location.href), storage: key => localStorage.getItem(key), cookies: readAccessCookies() };
}
