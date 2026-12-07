/** Any error response from the API. `code` is the stable error code, e.g. PRICE_EXCEEDS_MAX. */
export class SkinsMoneyException extends Error {
    constructor(
        message: string,
        public readonly status: number,
        public readonly code: string | null = null,
    ) {
        super(message);
        this.name = 'SkinsMoneyException';
    }
}

export type ValidationErrors = Record<string, string[]>;

/** HTTP 422: the request body failed validation. */
export class ValidationException extends SkinsMoneyException {
    constructor(
        public readonly errors: ValidationErrors,
        message = 'validation error',
    ) {
        super(message, 422, 'VALIDATION_ERROR');
        this.name = 'ValidationException';
    }

    getErrors(): ValidationErrors {
        return this.errors;
    }
}
