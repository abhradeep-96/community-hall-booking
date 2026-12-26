import { API, authHeaders } from './api';

// The checkout window (DemoCheckout.jsx) registers itself here when the app starts
let checkoutHandler = null;
export function registerCheckout(handler) {
  checkoutHandler = handler;
  return () => { if (checkoutHandler === handler) checkoutHandler = null; };
}

/**
 * Collects the advance for a booking through the simulated checkout window.
 * Resolves 'paid' (recorded by the backend) or 'dismissed' (user cancelled).
 * Rejects with an Error if something goes wrong.
 */
export async function payAdvance(bookingId, token) {
  const startRes = await fetch(`${API}/api/payments/start`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ booking_id: bookingId }),
  });
  const order = await startRes.json();
  if (!startRes.ok) throw new Error(order.error || 'Could not start the payment.');

  if (!checkoutHandler) throw new Error('The checkout window is not available.');
  const accepted = await checkoutHandler({ amount: order.amount / 100, hallName: order.hall_name });
  if (!accepted) return 'dismissed';

  const confirmRes = await fetch(`${API}/api/payments/confirm`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ booking_id: bookingId, order_id: order.order_id }),
  });
  const data = await confirmRes.json();
  if (!confirmRes.ok) throw new Error(data.error || 'Payment failed.');
  return 'paid';
}
