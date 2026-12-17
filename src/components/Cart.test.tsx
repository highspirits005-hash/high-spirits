import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CartProvider, useCart, type CartItem } from '@/context/CartContext';
import Cart from './Cart';
import CartDrawer from './MenuUI/CartDrawer';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

// @radix-ui/react-scroll-area observes viewport size via ResizeObserver.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const fetchMock = vi.fn();
const openMock = vi.fn();

const BUTTER_CHICKEN: CartItem = {
  id: 39,
  title: 'Butter Chicken',
  price: 23.99,
  quantity: 2,
};

const GARLIC_NAAN: CartItem = {
  id: 72,
  title: 'Garlic Naan',
  price: 4.5,
  quantity: 1,
};

const BUFFET_SEAT: CartItem = {
  id: -1,
  title: 'Buffet — All You Can Eat',
  price: 39.9,
  quantity: 1,
};

function Harness({
  initialItems = [BUTTER_CHICKEN, GARLIC_NAAN],
  includeMobileDrawer = false,
}: {
  initialItems?: CartItem[];
  includeMobileDrawer?: boolean;
}) {
  const HarnessControls = () => {
    const { addToCart, removeFromCart, updateQuantity, setIsOpen, clearCart, cart, totalPrice } =
      useCart();
    return (
      <div>
        <button
          type="button"
          data-testid="seed-cart"
          onClick={() => {
            initialItems.forEach((item) => addToCart(item));
          }}
        >
          Seed Cart
        </button>
        <button
          type="button"
          data-testid="inc-butter"
          onClick={() => updateQuantity(39, 3)}
        >
          Inc Butter Chicken
        </button>
        <button
          type="button"
          data-testid="remove-naan"
          onClick={() => removeFromCart(72)}
        >
          Remove Naan
        </button>
        <button type="button" data-testid="reset-cart" onClick={() => clearCart()}>
          Reset Cart
        </button>
        <button type="button" data-testid="open-cart" onClick={() => setIsOpen(true)}>
          Open Cart
        </button>
        <div data-testid="cart-summary">
          {cart.length}:{totalPrice.toFixed(2)}
        </div>
      </div>
    );
  };

  return (
    <CartProvider>
      <HarnessControls />
      <Cart />
      {includeMobileDrawer && <CartDrawer />}
    </CartProvider>
  );
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function openCheckoutWithSeededCart(
  user: ReturnType<typeof userEvent.setup>,
  items: CartItem[] = [BUTTER_CHICKEN, GARLIC_NAAN],
) {
  render(<Harness initialItems={items} />);
  await user.click(screen.getByTestId('seed-cart'));
  await user.click(screen.getByTestId('open-cart'));
  await user.click(screen.getByRole('button', { name: /^checkout$/i }));
}

async function fillCustomerDetails(
  user: ReturnType<typeof userEvent.setup>,
  overrides: {
    name?: string;
    phone?: string;
    email?: string;
    address?: string;
    notes?: string;
  } = {},
) {
  await user.type(screen.getByPlaceholderText('John Doe'), overrides.name ?? 'Aarav Sharma');
  await user.type(
    screen.getByPlaceholderText('+61 400 000 000'),
    overrides.phone ?? '0412 345 678',
  );
  const emailVal = overrides.email !== undefined ? overrides.email : 'aarav@example.com';
  if (emailVal) {
    await user.type(screen.getByPlaceholderText('john@example.com'), emailVal);
  }
  const addressVal =
    overrides.address !== undefined ? overrides.address : '12 Victoria St, Bunbury WA';
  if (addressVal) {
    await user.type(screen.getByPlaceholderText('123 Main St...'), addressVal);
  }
  const notesVal = overrides.notes !== undefined ? overrides.notes : 'Extra mint chutney';
  if (notesVal) {
    await user.type(screen.getByPlaceholderText('Extra cheese, no onions...'), notesVal);
  }
}

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  openMock.mockReset();
  openMock.mockImplementation(() => ({ opener: window }) as unknown as Window);
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('open', openMock);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.history.pushState({}, '', '/menu');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Cart WhatsApp Checkout + CRM Order Tracking', () => {
  it('1-6. submits exact cart, customer, currency, source/channel, and idempotency key payload on WhatsApp order', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_123',
          orderReference: 'HS-20261217-123456',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );

    await openCheckoutWithSeededCart(user, [BUTTER_CHICKEN, GARLIC_NAAN, BUFFET_SEAT]);
    await fillCustomerDetails(user);
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://crm.test/api/public/whatsapp-orders');
    expect(init.method).toBe('POST');
    expect(init.credentials).toBeUndefined();

    const body = JSON.parse(init.body as string);
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      'Idempotency-Key': body.idempotencyKey,
    });
    expect(body.idempotencyKey).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);

    expect(body).toMatchObject({
      customerName: 'Aarav Sharma',
      customerEmail: 'aarav@example.com',
      customerPhone: '0412 345 678',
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
        {
          menuItemId: 72,
          itemName: 'Garlic Naan',
          quantity: 1,
          unitPrice: 4.5,
          lineTotal: 4.5,
        },
        {
          menuItemId: -1,
          itemName: 'Buffet — All You Can Eat',
          quantity: 1,
          unitPrice: 39.9,
          lineTotal: 39.9,
        },
      ],
      subtotal: 92.38,
      total: 92.38,
      currency: 'AUD',
      source: 'website_menu',
      orderingChannel: 'whatsapp',
      sourcePage: '/menu',
      whatsappDestination: '61420408809',
    });
  });

  it('7 & 11-12. preserves the exact WhatsApp message and destination number 61420408809', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_123',
          orderReference: 'HS-20261217-123456',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );

    await openCheckoutWithSeededCart(user, [BUTTER_CHICKEN, GARLIC_NAAN]);
    await fillCustomerDetails(user);
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));

    expect(openMock).toHaveBeenCalledTimes(1);
    const [whatsappUrl, target] = openMock.mock.calls[0];
    expect(target).toBe('_blank');
    expect(whatsappUrl).toMatch(/^https:\/\/wa\.me\/61420408809\?text=/);

    const decodedText = decodeURIComponent((whatsappUrl as string).split('?text=')[1]);
    expect(decodedText).toBe(
      `🍽️ High Spirits — New Order\n\n` +
        `Customer:\nAarav Sharma\n0412 345 678\nEmail: aarav@example.com\nDelivery Address:\n12 Victoria St, Bunbury WA\n\n` +
        `Items:\n` +
        `• Butter Chicken x2 ($23.99 each) - $47.98\n` +
        `• Garlic Naan x1 ($4.50 each) - $4.50\n\n` +
        `Total: $52.48\n\n` +
        `Notes:\nExtra mint chutney`,
    );
  });

  it('8 & 10. opens WhatsApp synchronously and completes handoff even when CRM fails', async () => {
    const user = userEvent.setup();
    fetchMock.mockRejectedValue(new TypeError('Network failure'));

    await openCheckoutWithSeededCart(user, [BUTTER_CHICKEN]);
    await fillCustomerDetails(user, { email: '', address: '', notes: '' });
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));

    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock.mock.calls[0][0]).toMatch(/^https:\/\/wa\.me\/61420408809\?text=/);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('cart-summary').textContent).toBe('0:0.00');
  });

  it('9 & 10. opens WhatsApp immediately without waiting when CRM hangs and times out', async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(() => new Promise(() => {}));

    await openCheckoutWithSeededCart(user, [GARLIC_NAAN]);
    await fillCustomerDetails(user, { email: '', address: '', notes: '' });
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));

    expect(openMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('6. reuses the same idempotencyKey when retrying after popup block + CRM failure, and uses a new key for a changed cart', async () => {
    const user = userEvent.setup();
    openMock.mockReturnValue(null);
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false, message: 'Server error' }, 500));
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_retry',
          orderReference: 'HS-20261217-RETRY1',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );

    await openCheckoutWithSeededCart(user, [BUTTER_CHICKEN]);
    await fillCustomerDetails(user, { email: '', address: '', notes: '' });

    // First attempt: popup blocked, CRM fails 500 -> cart stays intact, fallback shown
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('link', { name: /open whatsapp with your order/i })).toBeInTheDocument();
    expect(screen.getByTestId('cart-summary').textContent).toBe('1:47.98');

    const firstKey = JSON.parse(fetchMock.mock.calls[0][1].body as string).idempotencyKey;

    // Retry same attempt: reuses exact same idempotencyKey
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const retryKey = JSON.parse(fetchMock.mock.calls[1][1].body as string).idempotencyKey;
    expect(retryKey).toBe(firstKey);

    // Go back to cart, increment quantity, return to checkout -> generates a fresh idempotencyKey
    await user.click(screen.getByRole('button', { name: /back to cart/i }));
    fireEvent.click(screen.getByTestId('inc-butter'));
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));

    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_new',
          orderReference: 'HS-20261217-NEW001',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const newCartKey = JSON.parse(fetchMock.mock.calls[2][1].body as string).idempotencyKey;
    expect(newCartKey).not.toBe(firstKey);
  });

  it('14. prevents duplicate submissions on rapid repeated clicks during the same checkout', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_1',
          orderReference: 'HS-20261217-FAST01',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );

    await openCheckoutWithSeededCart(user, [BUTTER_CHICKEN]);
    await fillCustomerDetails(user, { email: '', address: '', notes: '' });

    const form = document.getElementById('checkout-form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(openMock).toHaveBeenCalledTimes(1);
  });

  it('13 & 15. preserves add, quantity, remove, subtotal, and empty-cart / missing-field validation', async () => {
    const user = userEvent.setup();
    render(<Harness initialItems={[BUTTER_CHICKEN, GARLIC_NAAN]} />);

    expect(screen.getByTestId('cart-summary').textContent).toBe('0:0.00');
    await user.click(screen.getByTestId('seed-cart'));
    expect(screen.getByTestId('cart-summary').textContent).toBe('2:52.48');

    await user.click(screen.getByTestId('inc-butter'));
    expect(screen.getByTestId('cart-summary').textContent).toBe('2:76.47');

    await user.click(screen.getByTestId('remove-naan'));
    expect(screen.getByTestId('cart-summary').textContent).toBe('1:71.97');

    await user.click(screen.getByTestId('open-cart'));
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));

    fireEvent.submit(document.getElementById('checkout-form') as HTMLFormElement);
    expect(screen.getByText('Name and Phone are required.')).toBeInTheDocument();
    expect(openMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('reset-cart'));
    expect(screen.getByText(/your cart is empty/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('16. supports mobile CartDrawer opening the Cart checkout and tracking via WhatsApp', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          success: true,
          orderId: 'ord_mobile',
          orderReference: 'HS-20261217-MOBILE',
          status: 'whatsapp_handoff_initiated',
        },
        201,
      ),
    );

    render(<Harness initialItems={[GARLIC_NAAN]} includeMobileDrawer />);
    await user.click(screen.getByTestId('seed-cart'));
    await user.click(screen.getByRole('button', { name: /view cart/i }));
    await user.click(screen.getByRole('button', { name: /^checkout$/i }));
    await fillCustomerDetails(user, { email: '', address: '', notes: '' });
    await user.click(screen.getByRole('button', { name: /place order via whatsapp/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(openMock).toHaveBeenCalledTimes(1);
  });
});
