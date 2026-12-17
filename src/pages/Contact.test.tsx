import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Page chrome is irrelevant to the submission flow; MapBox needs WebGL, which jsdom
// does not provide. The form markup under test is untouched by these stubs.
vi.mock('@/components/Navbar', () => ({ default: () => <nav data-testid="navbar" /> }));
vi.mock('@/components/Footer', () => ({ default: () => <footer data-testid="footer" /> }));
vi.mock('@/components/MapBox', () => ({ default: () => <div data-testid="mapbox" /> }));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => toastSuccess(...args),
    error: (...args: unknown[]) => toastError(...args),
  },
}));

import Contact from './Contact';

const fetchMock = vi.fn();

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

/** Fills every required field (and optionally the phone) with valid values. */
async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  overrides: { phone?: string } = {},
) {
  await user.type(screen.getByLabelText(/your name/i), 'John Smith');
  await user.type(screen.getByLabelText(/^email$/i), 'john@example.com');
  if (overrides.phone) {
    await user.type(screen.getByLabelText(/phone/i), overrides.phone);
  }
  await user.type(screen.getByLabelText(/subject/i), 'General Enquiry');
  await user.type(screen.getByLabelText(/message/i), 'I would like more information.');
}

const submitButton = () => screen.getByRole('button', { name: /send message|sending/i });

beforeEach(() => {
  fetchMock.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.history.pushState({}, '', '/contact');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Contact form CRM integration', () => {
  it('1. calls the CRM contact endpoint', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, message: 'Thanks!', enquiryId: 'e1' }, 201),
    );
    render(<Contact />);

    await fillForm(user, { phone: '+61400000000' });
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('https://crm.test/api/public/contact');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('2. sends the exact payload field names', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: true, message: 'Thanks!' }, 201));
    render(<Contact />);

    await fillForm(user, { phone: '+61400000000' });
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({
      name: 'John Smith',
      email: 'john@example.com',
      phone: '+61400000000',
      subject: 'General Enquiry',
      message: 'I would like more information.',
      source: 'Contact Form',
      sourcePage: '/contact',
    });
    // `sourcePage` must stay relative.
    expect(body.sourcePage).not.toContain('://');
  });

  it('3. sends an empty string when phone is left blank', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: true, message: 'Thanks!' }, 201));
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.phone).toBe('');
    expect(Object.prototype.hasOwnProperty.call(body, 'phone')).toBe(true);
  });

  it('4. keeps subject required - native validation blocks the submit', async () => {
    const user = userEvent.setup();
    render(<Contact />);

    const subject = screen.getByLabelText(/subject/i);
    expect(subject).toBeRequired();
    expect((subject as HTMLInputElement).checkValidity()).toBe(false);

    await user.type(screen.getByLabelText(/your name/i), 'John Smith');
    await user.type(screen.getByLabelText(/^email$/i), 'john@example.com');
    await user.type(screen.getByLabelText(/message/i), 'Hello there.');
    await user.click(submitButton());

    // The browser never dispatches submit while a required field is empty.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('4b. the JS guard also blocks a submit event with an empty subject', async () => {
    const user = userEvent.setup();
    render(<Contact />);

    await user.type(screen.getByLabelText(/your name/i), 'John Smith');
    await user.type(screen.getByLabelText(/^email$/i), 'john@example.com');
    await user.type(screen.getByLabelText(/message/i), 'Hello there.');

    // Bypass native constraint validation to exercise the handler's own check.
    const form = submitButton().closest('form');
    if (!form) throw new Error('form not found');
    fireEvent.submit(form);

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Please fill in all required fields'),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('5. handles HTTP 201 - shows the server message and clears the form', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          message: 'Your enquiry has been submitted successfully.',
          enquiryId: 'e1',
        },
        201,
      ),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        'Your enquiry has been submitted successfully.',
      ),
    );
    expect(screen.getByLabelText(/your name/i)).toHaveValue('');
    expect(screen.getByLabelText(/message/i)).toHaveValue('');
  });

  it('6. displays HTTP 400 field errors on the matching fields', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: {
            email: 'Please enter a valid email address.',
            subject: 'Subject is too long.',
          },
        },
        400,
      ),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument(),
    );
    expect(screen.getByText('Subject is too long.')).toBeInTheDocument();
    expect(screen.getByLabelText(/^email$/i)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/^email$/i)).toHaveAttribute(
      'aria-describedby',
      'email-error',
    );
    // A field with no error is not marked invalid.
    expect(screen.getByLabelText(/your name/i)).toHaveAttribute('aria-invalid', 'false');
  });

  it('6b. shows an unknown-field 400 error as a form-level message', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: { form: 'Something about this submission was rejected.' },
        },
        400,
      ),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(
        screen.getByText('Something about this submission was rejected.'),
      ).toBeInTheDocument(),
    );
  });

  it('7. handles HTTP 429 with a friendly wait message', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Too many submissions. Please try again later.' },
        429,
        { 'Retry-After': '120' },
      ),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(
        screen.getByText(/too many submissions.*try again in about 2 minutes/i),
      ).toBeInTheDocument(),
    );
  });

  it('8. handles HTTP 500 without leaking internals', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Unable to submit your enquiry. Please try again.' },
        500,
      ),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(
        screen.getByText('Unable to submit your enquiry. Please try again.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(/stack|at Object|Error:/i)).toBeNull();
  });

  it('8b. handles HTTP 413 with a friendly message', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: false, message: 'too big' }, 413));
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(screen.getByText(/your message is too long/i)).toBeInTheDocument(),
    );
  });

  it('9. disables the submit button while submitting and restores it afterwards', async () => {
    const user = userEvent.setup();
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(submitButton()).toBeDisabled());
    expect(screen.getByRole('button', { name: /sending/i })).toBeInTheDocument();

    resolveFetch(jsonResponse({ success: true, message: 'Thanks!' }, 201));

    await waitFor(() => expect(submitButton()).toBeEnabled());
    expect(screen.getByRole('button', { name: /send message/i })).toBeInTheDocument();
  });

  it('9b. does not fire a second request while one is in flight', async () => {
    const user = userEvent.setup();
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    render(<Contact />);

    await fillForm(user);
    const button = submitButton();
    await user.click(button);
    await user.click(button);
    await user.click(button);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(jsonResponse({ success: true, message: 'Thanks!' }, 201));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
  });

  it('10. does not clear the form when the submission fails', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse({ success: false, message: 'Unable to submit your enquiry.' }, 500),
    );
    render(<Contact />);

    await fillForm(user, { phone: '+61400000000' });
    await user.click(submitButton());

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByLabelText(/your name/i)).toHaveValue('John Smith');
    expect(screen.getByLabelText(/^email$/i)).toHaveValue('john@example.com');
    expect(screen.getByLabelText(/phone/i)).toHaveValue('+61400000000');
    expect(screen.getByLabelText(/subject/i)).toHaveValue('General Enquiry');
    expect(screen.getByLabelText(/message/i)).toHaveValue(
      'I would like more information.',
    );
  });

  it('11. clears a field error once the customer edits that field', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: { email: 'Please enter a valid email address.' },
        },
        400,
      ),
    );
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument(),
    );

    await user.type(screen.getByLabelText(/^email$/i), 'x');

    expect(screen.queryByText('Please enter a valid email address.')).toBeNull();
  });

  it('12. sends no credentials, cookies or auth headers', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: true, message: 'Thanks!' }, 201));
    render(<Contact />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const init = fetchMock.mock.calls[0][1];
    expect(init.credentials).toBeUndefined();
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });
});
