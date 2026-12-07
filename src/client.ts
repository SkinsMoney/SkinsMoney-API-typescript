import { SkinsMoneyException, ValidationException, type ValidationErrors } from './exceptions.js';

export const DEFAULT_BASE_URL = 'https://api.skinsmoney.gg/v1/';

export type Query = Record<string, string | number | (string | number)[] | undefined>;

type Envelope<T> = {
    success: boolean;
    type: string;
    code?: string | null;
    message?: string;
    data: T;
    pagination?: Pagination;
};

export type Pagination = {
    total: number;
    per_page: number;
    current_page: number;
    pages: number;
    links: { next_page: string | null; previous_page: string | null; first_page: string };
};

export type Page<T> = { data: T[]; pagination: Pagination };

export class Client {
    private readonly baseUrl: string;

    constructor(
        private readonly token: string,
        baseUrl: string = DEFAULT_BASE_URL,
        private readonly fetchImpl: typeof fetch = fetch,
    ) {
        this.baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    }

    async get<T>(path: string, query?: Query): Promise<T> {
        return (await this.send<T>('GET', path, query)).data;
    }

    async getPage<T>(path: string, query?: Query): Promise<Page<T>> {
        const body = await this.send<T[]>('GET', path, query);
        return { data: body.data, pagination: body.pagination as Pagination };
    }

    async post<T>(path: string, payload: object): Promise<T> {
        return (await this.send<T>('POST', path, undefined, payload)).data;
    }

    private async send<T>(
        method: string,
        path: string,
        query?: Query,
        payload?: object,
    ): Promise<Envelope<T>> {
        const url = new URL(path, this.baseUrl);
        for (const [key, value] of Object.entries(query ?? {})) {
            if (value === undefined) continue;
            for (const item of Array.isArray(value) ? value : [value]) {
                url.searchParams.append(Array.isArray(value) ? `${key}[]` : key, String(item));
            }
        }

        const response = await this.fetchImpl(url, {
            method,
            headers: {
                Authorization: `Bearer ${this.token}`,
                Accept: 'application/json',
                ...(payload ? { 'Content-Type': 'application/json' } : {}),
            },
            body: payload ? JSON.stringify(payload) : undefined,
        });

        let body: Envelope<T> | undefined;
        try {
            body = (await response.json()) as Envelope<T>;
        } catch {
            body = undefined;
        }

        if (response.status === 422 && body) {
            throw new ValidationException((body.data ?? {}) as ValidationErrors, body.message);
        }

        if (!response.ok || !body || body.success === false) {
            const data = body?.data as { code?: string } | undefined;
            throw new SkinsMoneyException(
                body?.message ?? `HTTP ${response.status}`,
                response.status,
                body?.code ?? data?.code ?? null,
            );
        }

        return body;
    }
}
