import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  submitContactEnquiry,
  submitWalkInEnquiry,
  submitWhatsAppOrder,
  generateWhatsAppOrderIdempotencyKey,
  roundCurrency,
  rateLimitMessage,
  getSourcePage,
  CRM_API_BASE_URL,
  type ContactPayload,
  type WalkInPayload,
  type WhatsAppOrderPayload,
} from './crmApi';

const fetchMock = vi.fn();

const contactPayload: ContactPayload = {
  name: 'John Smith',
  email: 'john@example.com',
  phone: '+61400000000',
  subject: 'General Enquiry',
  message: 'I would like more information.',
  source: 'Contact Form',
  sourcePage: '/contact',
};

const walkInPayload: WalkInPayload = {
  fullName: 'John Smith',
  email: 'john@example.com',
  phoneNumber: '+61400000000',
  enquiry: 'I would like to enquire about an event.',
  source: 'Walk-In Popup',
  sourcePage: '/events',
};

const whatsappOrderPayload: WhatsAppOrderPayload = {
  idempotencyKey: 'wao_test-key-0001',
  customerName: 'Aarav Sharma',
  customerEmail: 'aarav@example.com',
  customerPhone: '+61412345678',
  deliveryAddress: '12 Victoria St, Bunbury WA',
  customerNotes: 'Extra mint chutney',
  items: [
    {
      menuItemId: 39,
      itemName: 'Butter Chicken',
      quantity: 2,
      unitPrice: 23.99,
      lineTotal: 47.98,
    },
  ],
  subtotal: 47.98,
  total: 47.98,
  currency: 'AUD',
  source: 'website_menu',
  orderingChannel: 'whatsapp',
  sourcePage: '/menu',
  whatsappDestination: '61420408809',
};

function jsonResponse(
  body: unknown,
  status: number,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('crmApi configuration', () => {
  it('reads the base URL from VITE_CRM_API_BASE_URL', () => {
    expect(CRM_API_BASE_URL).toBe('https://crm.test');
  });

  it('fails safely, without calling fetch, when the base URL is missing', async () => {
    vi.stubEnv('VITE_CRM_API_BASE_URL', '');
    vi.resetModules();
    const fresh = await import('./crmApi');

    const result = await fresh.submitContactEnquiry(contactPayload);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.kind).toBe('not_configured');
    expect(result.message).not.toMatch(/VITE_|undefined/);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('VITE_CRM_API_BASE_URL is not set'),
    );

    vi.resetModules();
  });
});

describe('submitContactEnquiry', () => {
  it('POSTs the exact payload to /api/public/contact with no credentials', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, message: 'Done.', enquiryId: 'abc' }, 201),
    );

    await submitContactEnquiry(contactPayload);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://crm.test/api/public/contact');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual(contactPayload);

    // Public endpoint: no cookies, no Authorization, no API key.
    expect(init.credentials).toBeUndefined();
    expect(Object.keys(init.headers)).toEqual(['Content-Type']);
  });

  it('maps HTTP 201 to a success result carrying the server message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: true, message: 'Your enquiry has been submitted successfully.', enquiryId: 'enq_1' },
        201,
      ),
    );

    const result = await submitContactEnquiry(contactPayload);

    expect(result).toMatchObject({
      kind: 'success',
      status: 201,
      message: 'Your enquiry has been submitted successfully.',
      enquiryId: 'enq_1',
    });
  });

  it('splits HTTP 400 errors into known fields and a form-level message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: {
            email: 'Please enter a valid email address.',
            body: 'Please check the submitted information.',
          },
        },
        400,
      ),
    );

    const result = await submitContactEnquiry(contactPayload);

    expect(result.kind).toBe('validation');
    if (result.kind !== 'validation') throw new Error('expected validation');
    expect(result.fieldErrors).toEqual({ email: 'Please enter a valid email address.' });
    // `body` is not a rendered field, so it surfaces as a form-level message.
    expect(result.formError).toBe('Please check the submitted information.');
  });

  it('prefers errors.form for the form-level message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: { form: 'Unrecognized key in request.' },
        },
        400,
      ),
    );

    const result = await submitContactEnquiry(contactPayload);

    if (result.kind !== 'validation') throw new Error('expected validation');
    expect(result.fieldErrors).toEqual({});
    expect(result.formError).toBe('Unrecognized key in request.');
  });

  it('maps HTTP 429 and reads Retry-After', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Too many submissions. Please try again later.' },
        429,
        { 'Retry-After': '120' },
      ),
    );

    const result = await submitContactEnquiry(contactPayload);

    expect(result).toMatchObject({
      kind: 'rate_limited',
      status: 429,
      retryAfterSeconds: 120,
    });
  });

  it('maps HTTP 413 to a friendly, customer-safe message', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, message: 'nope' }, 413));

    const result = await submitContactEnquiry(contactPayload);

    expect(result.kind).toBe('too_large');
    expect(result.message).toBe('Your message is too long. Please shorten it and try again.');
  });

  it('maps HTTP 500 to the server message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Unable to submit your enquiry. Please try again.' },
        500,
      ),
    );

    const result = await submitContactEnquiry(contactPayload);

    expect(result).toMatchObject({
      kind: 'server_error',
      status: 500,
      message: 'Unable to submit your enquiry. Please try again.',
    });
  });

  it('maps HTTP 403 (origin not allowed) without leaking internals', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, message: 'This origin is not permitted.' }, 403),
    );

    const result = await submitContactEnquiry(contactPayload);

    expect(result.kind).toBe('forbidden');
    expect(result.message).toBe(
      'Unable to submit your enquiry from this page. Please try again later.',
    );
  });

  it('survives a non-JSON error body instead of crashing', async () => {
    fetchMock.mockResolvedValue(
      new Response('<html>502 Bad Gateway</html>', {
        status: 502,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    const result = await submitContactEnquiry(contactPayload);

    expect(result).toMatchObject({
      kind: 'server_error',
      status: 502,
      message: 'Unable to submit your enquiry. Please try again.',
    });
  });

  it('survives an empty 201 body', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));

    const result = await submitContactEnquiry(contactPayload);

    expect(result).toMatchObject({
      kind: 'success',
      message: 'Your enquiry has been submitted successfully.',
    });
    if (result.kind !== 'success') throw new Error('expected success');
    expect(result.enquiryId).toBeUndefined();
  });

  it('maps a network failure and never retries', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await submitContactEnquiry(contactPayload);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.kind).toBe('network_error');
  });
});

describe('submitWalkInEnquiry', () => {
  it('POSTs the exact payload to /api/public/walk-in with no credentials', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, message: 'Done.', enquiryId: 'abc' }, 201),
    );

    await submitWalkInEnquiry(walkInPayload);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://crm.test/api/public/walk-in');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(walkInPayload);
    expect(init.credentials).toBeUndefined();
    expect(Object.keys(init.headers)).toEqual(['Content-Type']);
  });

  it('maps HTTP 400 onto the walk-in wire field names', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: { phoneNumber: 'Please enter a phone number.' },
        },
        400,
      ),
    );

    const result = await submitWalkInEnquiry(walkInPayload);

    if (result.kind !== 'validation') throw new Error('expected validation');
    expect(result.fieldErrors).toEqual({ phoneNumber: 'Please enter a phone number.' });
  });
});

describe('getSourcePage', () => {
  it('returns a relative pathname, never an absolute URL', () => {
    window.history.pushState({}, '', '/events?ref=hero');
    const page = getSourcePage();
    expect(page).toBe('/events');
    expect(page.startsWith('/')).toBe(true);
    expect(page).not.toContain('://');
  });
});

describe('rateLimitMessage', () => {
  it('returns the plain message when there is no Retry-After hint', () => {
    expect(rateLimitMessage({ message: 'Too many submissions.' })).toBe(
      'Too many submissions.',
    );
  });

  it('appends a seconds hint under a minute', () => {
    expect(
      rateLimitMessage({ message: 'Too many submissions.', retryAfterSeconds: 30 }),
    ).toBe('Too many submissions. Please try again in about 30 seconds.');
  });

  it('appends a minutes hint at or above a minute', () => {
    expect(
      rateLimitMessage({ message: 'Too many submissions.', retryAfterSeconds: 120 }),
    ).toBe('Too many submissions. Please try again in about 2 minutes.');
  });
});

describe('submitWhatsAppOrder', () => {
  it('POSTs the exact payload and Idempotency-Key header with no credentials', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_1',
          orderReference: 'HS-20261217-ABCDEF',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );

    const result = await submitWhatsAppOrder(whatsappOrderPayload);

    expect(result).toMatchObject({
      kind: 'success',
      status: 201,
      orderId: 'ord_1',
      orderReference: 'HS-20261217-ABCDEF',
      orderStatus: 'whatsapp_handoff_initiated',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://crm.test/api/public/whatsapp-orders');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBeUndefined();
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'Idempotency-Key': 'wao_test-key-0001',
    });
    expect(JSON.parse(init.body)).toEqual(whatsappOrderPayload);
  });

  it('recognizes HTTP 200 idempotent replay responses', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_1',
          orderReference: 'HS-20261217-ABCDEF',
          status: 'whatsapp_handoff_initiated',
          duplicate: true,
        },
        200,
      ),
    );

    const result = await submitWhatsAppOrder(whatsappOrderPayload);

    expect(result).toMatchObject({
      kind: 'success',
      status: 200,
      duplicate: true,
      orderReference: 'HS-20261217-ABCDEF',
    });
  });

  it('maps HTTP 409 idempotency conflict and never logs customer PII', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Idempotency key has already been used for a different order request.',
        },
        409,
      ),
    );

    const result = await submitWhatsAppOrder(whatsappOrderPayload);

    expect(result).toMatchObject({
      kind: 'conflict',
      status: 409,
    });
    const warnOutput = warnSpy.mock.calls.flat().join(' ');
    expect(warnOutput).not.toContain('Aarav');
    expect(warnOutput).not.toContain('61412345678');
    expect(warnOutput).not.toContain('Butter Chicken');
  });

  it('aborts and returns timeout when the backend exceeds timeoutMs', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    fetchMock.mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });

    const result = await submitWhatsAppOrder(whatsappOrderPayload, { timeoutMs: 25 });

    expect(result.kind).toBe('timeout');
    expect(result.status).toBe(0);
  });

  it('fails safely without calling fetch when VITE_CRM_API_BASE_URL is missing', async () => {
    vi.stubEnv('VITE_CRM_API_BASE_URL', '');
    vi.resetModules();
    const fresh = await import('./crmApi');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await fresh.submitWhatsAppOrder(whatsappOrderPayload);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.kind).toBe('not_configured');
    expect(warnSpy).toHaveBeenCalled();
    vi.resetModules();
  });

  it('generates valid idempotency keys and rounds currency cleanly', () => {
    const k1 = generateWhatsAppOrderIdempotencyKey();
    const k2 = generateWhatsAppOrderIdempotencyKey();
    expect(k1).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(k2).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(k1).not.toBe(k2);
    expect(roundCurrency(23.99 * 2)).toBe(47.98);
    expect(roundCurrency(4.99 + 7.99)).toBe(12.98);
  });
});
