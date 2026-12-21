export class IndustrialDomainError extends Error {
    readonly code: string;

    constructor(code: string, message: string) {
        super(message);
        this.name = 'IndustrialDomainError';
        this.code = code;
    }
}

export function reject(code: string, message: string): never {
    throw new IndustrialDomainError(code, message);
}
