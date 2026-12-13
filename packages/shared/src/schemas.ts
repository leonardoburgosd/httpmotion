import { z } from 'zod';

import type {
  AuthMode,
  BodyMode,
  HttpMethod,
  KeyValue,
  RequestAuth,
  RequestBody,
  RequestDef,
  SendRequestPayload,
} from './index.js';

/**
 * Runtime contracts for the shared model.
 *
 * The TypeScript types stay in `index.ts`; these schemas are the executable version used to
 * validate data crossing the API boundary. Keep both in sync — the schema tests fail if the
 * HTTP method list drifts.
 */

export const httpMethodSchema: z.ZodType<HttpMethod> = z.enum([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

export const keyValueSchema: z.ZodType<KeyValue> = z.object({
  id: z.string(),
  key: z.string(),
  value: z.string(),
  enabled: z.boolean(),
});

export const bodyModeSchema: z.ZodType<BodyMode> = z.enum(['none', 'json', 'text', 'form']);

export const requestBodySchema: z.ZodType<RequestBody> = z.object({
  mode: bodyModeSchema,
  raw: z.string(),
});

export const authModeSchema: z.ZodType<AuthMode> = z.enum(['none', 'bearer', 'basic']);

export const requestAuthSchema: z.ZodType<RequestAuth> = z.object({
  mode: authModeSchema,
  token: z.string(),
  username: z.string(),
  password: z.string(),
});

const requestDefObject = z.object({
  id: z.string(),
  name: z.string(),
  method: httpMethodSchema,
  url: z.string(),
  params: z.array(keyValueSchema),
  headers: z.array(keyValueSchema),
  body: requestBodySchema,
  auth: requestAuthSchema,
});

export const requestDefSchema: z.ZodType<RequestDef> = requestDefObject;

export const sendRequestPayloadSchema: z.ZodType<SendRequestPayload> = requestDefObject.omit({
  id: true,
  name: true,
});
