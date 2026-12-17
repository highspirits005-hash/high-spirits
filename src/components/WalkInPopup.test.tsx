import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import WalkInPopup from './WalkInPopup';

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

async function fillForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/full name/i), 'John Smith');
  await user.type(screen.getByLabelText(/email address/i), 'john@example.com');
  await user.type(screen.getByLabelText(/phone number/i), '+61400000000');
  await user.type(
    screen.getByLabelText(/your enquiry/i),
    'I would like to enquire about an event.',
  );
}

const submitButton = () =>
  screen.getByRole('button', { name: /submit enquiry|submitting/i });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.history.pushState({}, '', '/events');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Walk-In popup CRM integration', () => {
  it('1. calls the CRM walk-in endpoint', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    fetchMock.mockResolvedValue(
      jsonResponse({ success: true, message: 'Thanks!', enquiryId: 'e1' }, 201),
    );
    render(<WalkInPopup isOpen onClose={onClose} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('https://crm.test/api/public/walk-in');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('2. sends the exact payload field names', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: true, message: 'Thanks!' }, 201));
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({
      fullName: 'John Smith',
      email: 'john@example.com',
      phoneNumber: '+61400000000',
      enquiry: 'I would like to enquire about an event.',
      source: 'Walk-In Popup',
      sourcePage: '/events',
    });
    expect(body.sourcePage).not.toContain('://');
  });

  it('3. requires a phone number', async () => {
    const user = userEvent.setup();
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    const phone = screen.getByLabelText(/phone number/i);
    expect(phone).toBeRequired();
    expect((phone as HTMLInputElement).checkValidity()).toBe(false);

    await user.type(screen.getByLabelText(/full name/i), 'John Smith');
    await user.type(screen.getByLabelText(/email address/i), 'john@example.com');
    await user.type(screen.getByLabelText(/your enquiry/i), 'A question.');
    await user.click(submitButton());

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('3b. the JS guard rejects a whitespace-only phone number', async () => {
    const user = userEvent.setup();
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await user.type(screen.getByLabelText(/full name/i), 'John Smith');
    await user.type(screen.getByLabelText(/email address/i), 'john@example.com');
    await user.type(screen.getByLabelText(/phone number/i), '   ');
    await user.type(screen.getByLabelText(/your enquiry/i), 'A question.');

    const form = submitButton().closest('form');
    if (!form) throw new Error('form not found');
    fireEvent.submit(form);

    await waitFor(() =>
      expect(screen.getByText('Please enter a phone number.')).toBeInTheDocument(),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('4. handles HTTP 201 - shows the server message, then closes after the delay', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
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
    render(<WalkInPopup isOpen onClose={onClose} />);

    await fillForm(user);
    await user.click(submitButton());

    // Success screen shows the CRM's own message.
    await waitFor(() =>
      expect(
        screen.getByText('Your enquiry has been submitted successfully.'),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(/thank you/i)).toBeInTheDocument();
    // The popup closes only after the existing 2s acknowledgement delay.
    expect(onClose).not.toHaveBeenCalled();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1), { timeout: 4000 });
  });

  it('5. displays HTTP 400 field errors on the matching inputs', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          message: 'Please check the submitted information.',
          errors: {
            email: 'Please enter a valid email address.',
            phoneNumber: 'Phone number is too long.',
          },
        },
        400,
      ),
    );
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument(),
    );
    // `phoneNumber` (wire) is rendered against the `phone` input.
    expect(screen.getByText('Phone number is too long.')).toBeInTheDocument();
    expect(screen.getByLabelText(/phone number/i)).toHaveAttribute(
      'aria-describedby',
      'walkin-phone-error',
    );
    expect(screen.getByLabelText(/full name/i)).toHaveAttribute('aria-invalid', 'false');
  });

  it('6. handles HTTP 429 with a friendly wait message', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Too many submissions. Please try again later.' },
        429,
        { 'Retry-After': '30' },
      ),
    );
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(
        screen.getByText(/too many submissions.*try again in about 30 seconds/i),
      ).toBeInTheDocument(),
    );
  });

  it('7. handles HTTP 500 without leaking internals', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Unable to submit your enquiry. Please try again.' },
        500,
      ),
    );
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(
        screen.getByText('Unable to submit your enquiry. Please try again.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(/stack|at Object|Error:/i)).toBeNull();
  });

  it('7b. handles HTTP 413 with a friendly message', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: false, message: 'too big' }, 413));
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(screen.getByText(/your message is too long/i)).toBeInTheDocument(),
    );
  });

  it('8. disables the submit button while submitting and restores it afterwards', async () => {
    const user = userEvent.setup();
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(submitButton()).toBeDisabled());
    expect(screen.getByRole('button', { name: /submitting/i })).toBeInTheDocument();

    resolveFetch(jsonResponse({ success: false, message: 'Server error.' }, 500));

    await waitFor(() => expect(submitButton()).toBeEnabled());
    expect(screen.getByRole('button', { name: /submit enquiry/i })).toBeInTheDocument();
  });

  it('8b. does not fire a second request while one is in flight', async () => {
    const user = userEvent.setup();
    let resolveFetch: (value: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    const button = submitButton();
    await user.click(button);
    await user.click(button);
    await user.click(button);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(jsonResponse({ success: false, message: 'Server error.' }, 500));
    await waitFor(() => expect(screen.getByText('Server error.')).toBeInTheDocument());
  });

  it('9. does not close the popup or clear the form on failure', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    fetchMock.mockResolvedValue(
      jsonResponse(
        { success: false, message: 'Unable to submit your enquiry. Please try again.' },
        500,
      ),
    );
    render(<WalkInPopup isOpen onClose={onClose} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() =>
      expect(
        screen.getByText('Unable to submit your enquiry. Please try again.'),
      ).toBeInTheDocument(),
    );

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/thank you/i)).toBeNull();
    expect(screen.getByLabelText(/full name/i)).toHaveValue('John Smith');
    expect(screen.getByLabelText(/email address/i)).toHaveValue('john@example.com');
    expect(screen.getByLabelText(/phone number/i)).toHaveValue('+61400000000');
    expect(screen.getByLabelText(/your enquiry/i)).toHaveValue(
      'I would like to enquire about an event.',
    );
  });

  it('10. sends no credentials, cookies or auth headers', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(jsonResponse({ success: true, message: 'Thanks!' }, 201));
    render(<WalkInPopup isOpen onClose={vi.fn()} />);

    await fillForm(user);
    await user.click(submitButton());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const init = fetchMock.mock.calls[0][1];
    expect(init.credentials).toBeUndefined();
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('11. renders nothing while closed', () => {
    render(<WalkInPopup isOpen={false} onClose={vi.fn()} />);
    expect(screen.queryByLabelText(/full name/i)).toBeNull();
  });
});
