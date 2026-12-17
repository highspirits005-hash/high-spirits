/**
 * High Spirits CRM public API client.
 *
 * Deliberately separate from `src/lib/api.ts` (Strapi CMS) so that the existing CMS
 * content requests are entirely unaffected by CRM changes, and vice versa.
 *
 * These endpoints are PUBLIC submission endpoints:
 *  - no API key, no Authorization header, no CRM session cookie
 *  - no `credentials: "include"`
 *
 * Base URL comes from `VITE_CRM_API_BASE_URL` (see `.env.example`). There is no
 * fallback to Strapi or to any hardcoded host: if the variable is missing the client
 * fails safely with a `not_configured` result and a console error for developers.
 */

/** Configured CRM base URL, trailing slashes removed. Empty string when unset. */
export const CRM_API_BASE_URL: string = (
  import.meta.env.VITE_CRM_API_BASE_URL ?? ''
)
  .trim()
  .replace(/\/+$/, '');

/* -------------------------------------------------------------------------- */
/* Payload types                                                              */
/* -------------------------------------------------------------------------- */

/**
 * `POST /api/public/contact` request body.
 * Field names mirror the existing Contact form contract exactly.
 */
export interface ContactPayload {
  name: string;
  email: string;
  /** Optional on the form; sent as an empty string when blank. */
  phone: string;
  subject: string;
  message: string;
  source: 'Contact Form';
  /** Relative pathname only, e.g. `/contact`. Never an absolute URL. */
  sourcePage: string;
}

/**
 * `POST /api/public/walk-in` request body.
 * Field names mirror the existing Walk-In popup contract exactly.
 */
export interface WalkInPayload {
  fullName: string;
  email: string;
  phoneNumber: string;
  enquiry: string;
  source: 'Walk-In Popup';
  /** Relative pathname only, e.g. `/events`. Never an absolute URL. */
  sourcePage: string;
}

/* -------------------------------------------------------------------------- */
/* Response types                                                             */
/* -------------------------------------------------------------------------- */

/** HTTP 201 body returned by both endpoints. */
export interface CrmSuccessResponse {
  success: true;
  message: string;
  enquiryId?: string;
}

/** HTTP 400 body: `errors` is keyed by field name, plus an optional `form` key. */
export interface CrmValidationErrorResponse {
  success: false;
  message: string;
  errors?: Record<string, string>;
}

/** Any other non-2xx body (403 / 413 / 429 / 500). */
export interface CrmErrorResponse {
  success: false;
  message: string;
}

export type CrmResponseBody =
  | CrmSuccessResponse
  | CrmValidationErrorResponse
  | CrmErrorResponse;

/** Field-keyed validation messages, e.g. `{ email: 'Please enter a valid…' }`. */
export type CrmFieldErrors = Record<string, string>;

/**
 * Normalised outcome of a submission. Components switch on `kind` so no component
 * has to know about status codes or response shapes.
 */
export type CrmSubmissionResult =
  /** HTTP 201 - accepted and stored. */
  | { kind: 'success'; status: number; message: string; enquiryId?: string }
  /** HTTP 400 - per-field messages, plus a form-level message for unmapped keys. */
  | {
      kind: 'validation';
      status: number;
      message: string;
      fieldErrors: CrmFieldErrors;
      formError?: string;
    }
  /** HTTP 429 - too many submissions; `retryAfterSeconds` from the `Retry-After` header. */
  | { kind: 'rate_limited'; status: number; message: string; retryAfterSeconds?: number }
  /** HTTP 413 - request body above the server cap. */
  | { kind: 'too_large'; status: number; message: string }
  /** HTTP 403 - browser origin not on the CRM allow-list. */
  | { kind: 'forbidden'; status: number; message: string }
  /** HTTP 500 or any other unexpected status. */
  | { kind: 'server_error'; status: number; message: string }
  /** Request never completed (offline, DNS, CORS preflight blocked, abort). */
  | { kind: 'network_error'; status: 0; message: string }
  /** `VITE_CRM_API_BASE_URL` is not configured. */
  | { kind: 'not_configured'; status: 0; message: string };

/* -------------------------------------------------------------------------- */
/* Customer-facing fallback copy                                              */
/* -------------------------------------------------------------------------- */

const FALLBACK_MESSAGES = {
  success: 'Your enquiry has been submitted successfully.',
  validation: 'Please check the submitted information.',
  rateLimited: 'Too many submissions. Please wait a moment and try again.',
  tooLarge: 'Your message is too long. Please shorten it and try again.',
  forbidden: 'Unable to submit your enquiry from this page. Please try again later.',
  serverError: 'Unable to submit your enquiry. Please try again.',
  networkError:
    'We could not reach our servers. Please check your connection and try again.',
  notConfigured: 'Unable to submit your enquiry right now. Please try again later.',
} as const;

/* -------------------------------------------------------------------------- */
/* Internals                                                                  */
/* -------------------------------------------------------------------------- */

/** Current relative pathname, for the `sourcePage` field. Never an absolute URL. */
export function getSourcePage(): string {
  if (typeof window === 'undefined') return '';
  const path = window.location.pathname;
  return path && path.startsWith('/') ? path : '';
}

/** Reads a JSON body without throwing on empty or non-JSON responses. */
async function readJsonSafely(response: Response): Promise<unknown> {
  try {
    const text = await response.text();
    if (!text) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Server-supplied message, or `fallback` when absent/blank/not a string. */
function readMessage(body: unknown, fallback: string): string {
  if (isRecord(body) && typeof body.message === 'string' && body.message.trim()) {
    return body.message.trim();
  }
  return fallback;
}

/** Collects `errors` into `{ field: message }`, ignoring non-string values. */
function readErrors(body: unknown): CrmFieldErrors {
  if (!isRecord(body) || !isRecord(body.errors)) return {};
  const out: CrmFieldErrors = {};
  for (const [field, message] of Object.entries(body.errors)) {
    if (typeof message === 'string' && message.trim()) out[field] = message.trim();
  }
  return out;
}

function readRetryAfterSeconds(response: Response): number | undefined {
  const header = response.headers?.get?.('Retry-After');
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : undefined;
}

/**
 * Splits a 400 `errors` object into messages for fields the form actually renders
 * and a single form-level message for everything else (`form`, `body`, unknown keys).
 */
function partitionValidationErrors(
  errors: CrmFieldErrors,
  knownFields: readonly string[],
): { fieldErrors: CrmFieldErrors; formError?: string } {
  const fieldErrors: CrmFieldErrors = {};
  const unmapped: string[] = [];

  for (const [field, message] of Object.entries(errors)) {
    if (field !== 'form' && knownFields.includes(field)) {
      fieldErrors[field] = message;
    } else {
      unmapped.push(message);
    }
  }

  // `errors.form` first when present, so the server's own form-level copy wins.
  const formError = errors.form ?? unmapped[0];
  return { fieldErrors, formError };
}

/**
 * POSTs a public submission and normalises the outcome.
 * Never throws, never retries, and never sends credentials.
 */
async function submitPublic(
  path: '/api/public/contact' | '/api/public/walk-in',
  payload: ContactPayload | WalkInPayload,
  knownFields: readonly string[],
  signal?: AbortSignal,
): Promise<CrmSubmissionResult> {
  if (!CRM_API_BASE_URL) {
    // Developer-facing only; the customer sees `FALLBACK_MESSAGES.notConfigured`.
    console.error(
      '[crmApi] VITE_CRM_API_BASE_URL is not set. ' +
        'Add it to your environment (see .env.example) - e.g. ' +
        'VITE_CRM_API_BASE_URL=https://high-spirits-backend.vercel.app',
    );
    return {
      kind: 'not_configured',
      status: 0,
      message: FALLBACK_MESSAGES.notConfigured,
    };
  }

  let response: Response;
  try {
    response = await fetch(`${CRM_API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (error) {
    console.error(`[crmApi] Request to ${path} failed:`, error);
    return {
      kind: 'network_error',
      status: 0,
      message: FALLBACK_MESSAGES.networkError,
    };
  }

  const body = await readJsonSafely(response);

  if (response.status === 201 || (response.ok && response.status !== 204)) {
    const enquiryId =
      isRecord(body) && typeof body.enquiryId === 'string' ? body.enquiryId : undefined;
    return {
      kind: 'success',
      status: response.status,
      message: readMessage(body, FALLBACK_MESSAGES.success),
      enquiryId,
    };
  }

  switch (response.status) {
    case 400: {
      const { fieldErrors, formError } = partitionValidationErrors(
        readErrors(body),
        knownFields,
      );
      return {
        kind: 'validation',
        status: 400,
        message: readMessage(body, FALLBACK_MESSAGES.validation),
        fieldErrors,
        formError,
      };
    }
    case 403:
      console.error(`[crmApi] ${path} rejected this origin (HTTP 403).`);
      return {
        kind: 'forbidden',
        status: 403,
        message: FALLBACK_MESSAGES.forbidden,
      };
    case 413:
      return {
        kind: 'too_large',
        status: 413,
        message: FALLBACK_MESSAGES.tooLarge,
      };
    case 429:
      return {
        kind: 'rate_limited',
        status: 429,
        message: readMessage(body, FALLBACK_MESSAGES.rateLimited),
        retryAfterSeconds: readRetryAfterSeconds(response),
      };
    default:
      console.error(`[crmApi] ${path} returned HTTP ${response.status}.`);
      return {
        kind: 'server_error',
        status: response.status,
        message: readMessage(body, FALLBACK_MESSAGES.serverError),
      };
  }
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/** Fields the Contact form renders, for 400 error mapping. */
export const CONTACT_FIELDS = ['name', 'email', 'phone', 'subject', 'message'] as const;

/** Fields the Walk-In popup renders, for 400 error mapping. */
export const WALK_IN_FIELDS = ['fullName', 'email', 'phoneNumber', 'enquiry'] as const;

/** `POST /api/public/contact`. */
export function submitContactEnquiry(
  payload: ContactPayload,
  signal?: AbortSignal,
): Promise<CrmSubmissionResult> {
  return submitPublic('/api/public/contact', payload, CONTACT_FIELDS, signal);
}

/** `POST /api/public/walk-in`. */
export function submitWalkInEnquiry(
  payload: WalkInPayload,
  signal?: AbortSignal,
): Promise<CrmSubmissionResult> {
  return submitPublic('/api/public/walk-in', payload, WALK_IN_FIELDS, signal);
}

/**
 * Friendly "please wait" copy for a 429, including the `Retry-After` hint when the
 * server sent one.
 */
export function rateLimitMessage(result: {
  message: string;
  retryAfterSeconds?: number;
}): string {
  const { retryAfterSeconds } = result;
  if (!retryAfterSeconds) return result.message;
  const minutes = Math.ceil(retryAfterSeconds / 60);
  const wait =
    retryAfterSeconds < 60
      ? `${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'}`
      : `${minutes} minute${minutes === 1 ? '' : 's'}`;
  return `${result.message} Please try again in about ${wait}.`;
}

/* -------------------------------------------------------------------------- */
/* WhatsApp Order Tracking API (`POST /api/public/whatsapp-orders`)           */
/* -------------------------------------------------------------------------- */

export const WHATSAPP_ORDER_TIMEOUT_MS = 8000;

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface WhatsAppOrderItemPayload {
  menuItemId: number | string | null;
  itemName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  variants?: string[];
  specialInstructions?: string | null;
}

export interface WhatsAppOrderPayload {
  idempotencyKey: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  customerNotes: string;
  items: WhatsAppOrderItemPayload[];
  subtotal: number;
  total: number;
  currency: 'AUD';
  source: 'website_menu';
  orderingChannel: 'whatsapp';
  sourcePage: string;
  whatsappDestination: string;
}

export type WhatsAppOrderResult =
  | {
      kind: 'success';
      status: number;
      orderId?: string;
      orderReference?: string;
      orderStatus?: string;
      duplicate?: boolean;
    }
  | {
      kind: 'validation';
      status: 400;
      message: string;
      fieldErrors: CrmFieldErrors;
      formError?: string;
    }
  | { kind: 'conflict'; status: 409; message: string }
  | { kind: 'rate_limited'; status: 429; message: string; retryAfterSeconds?: number }
  | { kind: 'too_large'; status: 413; message: string }
  | { kind: 'forbidden'; status: 403; message: string }
  | { kind: 'server_error'; status: number; message: string }
  | { kind: 'timeout'; status: 0; message: string }
  | { kind: 'network_error'; status: 0; message: string }
  | { kind: 'not_configured'; status: 0; message: string };

export interface SubmitWhatsAppOrderOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function generateWhatsAppOrderIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `wao_${globalThis.crypto.randomUUID()}`;
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 12);
  return `wao_${timePart}_${randPart}`;
}

function logDevOrderDiagnostic(message: string): void {
  if (import.meta.env.DEV) {
    console.warn(`[crmApi] ${message}`);
  }
}

/**
 * `POST /api/public/whatsapp-orders`.
 *
 * Secondary, non-blocking tracking call fired alongside the synchronous WhatsApp
 * handoff. Never throws, never logs PII or cart contents, and times out safely.
 */
export async function submitWhatsAppOrder(
  payload: WhatsAppOrderPayload,
  options: SubmitWhatsAppOrderOptions = {},
): Promise<WhatsAppOrderResult> {
  if (!CRM_API_BASE_URL) {
    logDevOrderDiagnostic('VITE_CRM_API_BASE_URL is not set; skipping order tracking.');
    return {
      kind: 'not_configured',
      status: 0,
      message: FALLBACK_MESSAGES.notConfigured,
    };
  }

  const timeoutMs = options.timeoutMs ?? WHATSAPP_ORDER_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  let response: Response;
  try {
    response = await fetch(`${CRM_API_BASE_URL}/api/public/whatsapp-orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch {
    if (timedOut) {
      logDevOrderDiagnostic(`WhatsApp order tracking timed out after ${timeoutMs}ms.`);
      return {
        kind: 'timeout',
        status: 0,
        message: FALLBACK_MESSAGES.networkError,
      };
    }
    logDevOrderDiagnostic('WhatsApp order tracking request failed due to a network error.');
    return {
      kind: 'network_error',
      status: 0,
      message: FALLBACK_MESSAGES.networkError,
    };
  } finally {
    if (timer !== null) clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }

  const body = await readJsonSafely(response);

  if (response.status === 201 || (response.ok && response.status !== 204)) {
    return {
      kind: 'success',
      status: response.status,
      orderId: isRecord(body) && typeof body.orderId === 'string' ? body.orderId : undefined,
      orderReference:
        isRecord(body) && typeof body.orderReference === 'string'
          ? body.orderReference
          : undefined,
      orderStatus: isRecord(body) && typeof body.status === 'string' ? body.status : undefined,
      duplicate: isRecord(body) && typeof body.duplicate === 'boolean' ? body.duplicate : undefined,
    };
  }

  switch (response.status) {
    case 400: {
      const { fieldErrors, formError } = partitionValidationErrors(readErrors(body), []);
      logDevOrderDiagnostic('WhatsApp order tracking rejected with HTTP 400.');
      return {
        kind: 'validation',
        status: 400,
        message: readMessage(body, FALLBACK_MESSAGES.validation),
        fieldErrors,
        formError,
      };
    }
    case 403:
      logDevOrderDiagnostic('WhatsApp order tracking rejected this origin (HTTP 403).');
      return {
        kind: 'forbidden',
        status: 403,
        message: FALLBACK_MESSAGES.forbidden,
      };
    case 409:
      logDevOrderDiagnostic('WhatsApp order tracking received HTTP 409 idempotency conflict.');
      return {
        kind: 'conflict',
        status: 409,
        message: readMessage(body, FALLBACK_MESSAGES.validation),
      };
    case 413:
      logDevOrderDiagnostic('WhatsApp order tracking rejected with HTTP 413.');
      return {
        kind: 'too_large',
        status: 413,
        message: FALLBACK_MESSAGES.tooLarge,
      };
    case 429:
      logDevOrderDiagnostic('WhatsApp order tracking rate-limited (HTTP 429).');
      return {
        kind: 'rate_limited',
        status: 429,
        message: readMessage(body, FALLBACK_MESSAGES.rateLimited),
        retryAfterSeconds: readRetryAfterSeconds(response),
      };
    default:
      logDevOrderDiagnostic(`WhatsApp order tracking returned HTTP ${response.status}.`);
      return {
        kind: 'server_error',
        status: response.status,
        message: readMessage(body, FALLBACK_MESSAGES.serverError),
      };
  }
}
