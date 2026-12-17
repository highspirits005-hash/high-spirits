import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  submitContactEnquiry,
  submitWalkInEnquiry,
  rateLimitMessage,
  getSourcePage,
  CRM_API_BASE_URL,
  type ContactPayload,
  type WalkInPayload,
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
