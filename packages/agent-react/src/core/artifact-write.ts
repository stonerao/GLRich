export class ArtifactCommitError extends Error {
    constructor(message: string, readonly uncertain: boolean) { super(message); this.name = 'ArtifactCommitError'; }
}

export class BindingCommitError extends ArtifactCommitError {
    constructor(message: string, uncertain: boolean) { super(message, uncertain); this.name = 'BindingCommitError'; }
}
