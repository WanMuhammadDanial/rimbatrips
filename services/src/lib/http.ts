import type { APIGatewayProxyEventV2, APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { log } from './log.ts';

/** An error the caller is allowed to see. Anything else becomes a plain 500. */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

export type Reply = APIGatewayProxyStructuredResultV2;
export type PublicEvent = APIGatewayProxyEventV2;
export type UserEvent = APIGatewayProxyEventV2WithJWTAuthorizer;

export const json = (statusCode: number, body: unknown, headers: Record<string, string> = {}): Reply => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  body: JSON.stringify(body),
});

/** Who is calling. API Gateway has already checked the signature; we only read the result (course: week 6). */
export function userId(event: UserEvent): string {
  const sub = event.requestContext.authorizer?.jwt?.claims?.sub;
  if (typeof sub !== 'string' || !sub) throw new HttpError(401, 'unauthenticated', 'Log in first.');
  return sub;
}

export function readJson(event: { body?: string; isBase64Encoded?: boolean }): Record<string, unknown> {
  const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : (event.body ?? '');
  if (raw.length > 10_000) throw new HttpError(413, 'too_large', 'The request is too large.');
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch { /* handled below */ }
  throw new HttpError(400, 'bad_json', 'The body must be a JSON object.');
}

type Route<E> = (event: E) => Promise<Reply>;

/** Small router: route key to function, with logging and safe errors around it. */
export const router = <E extends { routeKey: string; requestContext: { requestId: string } }>(routes: Record<string, Route<E>>) =>
  async (event: E): Promise<Reply> => {
    const started = Date.now();
    const base = { route: event.routeKey, requestId: event.requestContext.requestId };
    try {
      const route = routes[event.routeKey];
      if (!route) throw new HttpError(404, 'not_found', 'No such route.');
      const reply = await route(event);
      log.info('request', { ...base, status: reply.statusCode, ms: Date.now() - started });
      return reply;
    } catch (error) {
      if (error instanceof HttpError) {
        log.info('request', { ...base, status: error.status, code: error.code, ms: Date.now() - started });
        return json(error.status, { error: { code: error.code, message: error.message } });
      }
      log.error('request failed', error, { ...base, ms: Date.now() - started });
      // Rethrow: Lambda then counts an Error, and that is what the alarm watches. API Gateway answers 500 without details.
      throw error;
    }
  };
