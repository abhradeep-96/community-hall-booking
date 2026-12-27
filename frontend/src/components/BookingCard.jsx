import { useState } from 'react';
import Icon from './Icons';
import { formatPrice } from '../utils/hallHelpers';
import { fmtDate, fmtTime, isPastDate, displayStatus, STATUS_META } from '../utils/bookingHelpers';

// Request -> Payment -> Decision tracker
function Tracker({ booking }) {
  const paid = booking.payment_status === 'paid';
  const decided = booking.status === 'approved' || booking.status === 'rejected';
  const steps = [
    { label: 'Request sent', done: true },
    { label: 'Advance paid', done: paid },
    {
      label: booking.status === 'rejected' ? 'Rejected' : booking.status === 'approved' ? 'Approved' : 'Admin review',
      done: decided,
      bad: booking.status === 'rejected',
    },
  ];
  return (
    <ol className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-center sm:flex-1 sm:last:flex-none">
          <span className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                s.bad ? 'bg-red-500 text-white' : s.done ? 'bg-sage text-white' : 'bg-walnut/10 text-walnut/50'
              }`}
            >
              {s.bad ? '!' : s.done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={`text-xs font-semibold ${s.done ? 'text-walnut' : 'text-walnut/50'}`}>{s.label}</span>
          </span>
          {i < steps.length - 1 && <span className={`mx-2 hidden h-0.5 flex-1 sm:block ${s.done ? 'bg-sage' : 'bg-walnut/10'}`} />}
        </li>
      ))}
    </ol>
  );
}

export default function BookingCard({ booking: b, busy, onCancel, onPay, onDownload }) {
  const [confirming, setConfirming] = useState(false);
  const status = displayStatus(b);
  const meta = STATUS_META[status] || STATUS_META.pending;
  const past = isPastDate(b.booking_date);
  const canCancel = !past && (b.status === 'pending' || b.status === 'approved') && !b.balance_received_at;
  const balance = Math.max(0, b.total_amount - b.advance_amount);
  const balanceLine = b.status === 'approved' && balance > 0
    ? (b.balance_received_at
        ? { text: `Balance ${formatPrice(balance)} received`, cls: 'text-sage-dark' }
        : { text: `Balance ${formatPrice(balance)} due at venue`, cls: 'text-glow-dark' })
    : null;
  const needsPayment = !past && b.status === 'pending' && b.payment_status === 'unpaid';
  const showTracker = !past && ['pending', 'approved', 'rejected'].includes(b.status);

  const paymentLine =
    b.payment_status === 'paid' ? { text: `Advance ${formatPrice(b.advance_amount)} paid`, cls: 'text-sage-dark' }
    : b.payment_status === 'refunded' ? { text: `Advance ${formatPrice(b.advance_amount)} refunded`, cls: 'text-sage-dark' }
    : b.payment_status === 'refund_pending' ? { text: `Refund of ${formatPrice(b.advance_amount)} pending`, cls: 'text-glow-dark' }
    : b.status === 'cancelled' || b.status === 'rejected' ? null
    : { text: `Advance ${formatPrice(b.advance_amount)} due`, cls: 'text-glow-dark' };

  return (
    <article className="rounded-2xl border border-walnut/10 bg-white p-5 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl font-bold text-walnut">{b.hall_name}</h3>
          <p className="text-xs text-walnut/50">Booking #{b.id}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${meta.cls}`}>{meta.label}</span>
      </div>

      <ul className="mt-4 space-y-2 text-sm text-walnut/80">
        <li className="flex items-center gap-2"><Icon name="calendar" className="h-4 w-4 text-sage-dark" />{fmtDate(b.booking_date)}</li>
        {b.start_time && (
          <li className="flex items-center gap-2"><Icon name="clock" className="h-4 w-4 text-sage-dark" />{fmtTime(b.start_time)} – {fmtTime(b.end_time)}</li>
        )}
        {b.guests && (
          <li className="flex items-center gap-2"><Icon name="users" className="h-4 w-4 text-sage-dark" />{b.guests} guests</li>
        )}
      </ul>

      {showTracker && <Tracker booking={b} />}

      {(b.status === 'rejected' || b.status === 'cancelled') && b.admin_note && (
        <p className={`mt-4 rounded-xl px-3 py-2 text-sm ${b.status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-walnut/5 text-walnut/80'}`}>
          <span className="font-semibold">{b.status === 'rejected' ? 'Reason from admin:' : 'Note:'}</span> {b.admin_note}
        </p>
      )}

      <div className="mt-4 flex items-end justify-between gap-3 border-t border-walnut/10 pt-3">
        <div>
          <p className="text-xs text-walnut/50">Total</p>
          <p className="text-lg font-bold text-walnut">{formatPrice(b.total_amount)}</p>
        </div>
        <div className="text-right">
          {paymentLine && <p className={`text-sm font-semibold ${paymentLine.cls}`}>{paymentLine.text}</p>}
          {balanceLine && <p className={`text-sm font-semibold ${balanceLine.cls}`}>{balanceLine.text}</p>}
        </div>
      </div>

      {b.status === 'approved' && b.balance_received_at && !past && (
        <p className="mt-3 text-xs text-walnut/60">The balance has been received. To cancel this booking, please contact the hall management.</p>
      )}

      {(b.status === 'approved' || ['paid', 'refund_pending', 'refunded'].includes(b.payment_status)) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {b.status === 'approved' && (
            <button
              disabled={busy}
              onClick={() => onDownload('permit', b)}
              className="flex items-center gap-2 rounded-xl bg-sage-dark px-4 py-2 text-sm font-bold text-white transition hover:bg-sage disabled:opacity-60"
            >
              <Icon name="download" className="h-4 w-4" /> Download permit
            </button>
          )}
          {['paid', 'refund_pending', 'refunded'].includes(b.payment_status) && (
            <button
              disabled={busy}
              onClick={() => onDownload('receipt', b)}
              className="flex items-center gap-2 rounded-xl border border-walnut/20 px-4 py-2 text-sm font-semibold text-walnut transition hover:border-sage hover:bg-sage-light disabled:opacity-60"
            >
              <Icon name="download" className="h-4 w-4" /> Download receipt
            </button>
          )}
        </div>
      )}

      {(needsPayment || canCancel) && (
        <div className="mt-4">
          {!confirming && needsPayment && b.pay_seconds_left != null && (
            <p className="mb-2 text-xs font-semibold text-glow-dark">
              {b.pay_seconds_left > 0
                ? `Pay within ${Math.ceil(b.pay_seconds_left / 60)} min to keep this date.`
                : 'The payment window has closed. This request will be released shortly.'}
            </p>
          )}
          {confirming ? (
            <div className="rounded-xl bg-cream p-3">
              <p className="text-sm text-walnut">
                {b.payment_status === 'paid'
                  ? 'Cancel this booking? Your advance will be marked for refund.'
                  : 'Cancel this booking? The date will be released.'}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  disabled={busy}
                  onClick={() => { setConfirming(false); onCancel(b); }}
                  className="flex-1 rounded-xl bg-red-600 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
                >
                  Yes, cancel
                </button>
                <button onClick={() => setConfirming(false)} className="flex-1 rounded-xl border border-walnut/20 py-2 text-sm font-semibold text-walnut transition hover:bg-white">
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              {needsPayment && (
                <button
                  disabled={busy}
                  onClick={() => onPay(b)}
                  className="flex-1 rounded-xl bg-glow py-2.5 text-sm font-bold text-white shadow shadow-glow/30 transition hover:bg-glow-dark disabled:opacity-60"
                >
                  {busy ? 'Please wait...' : `Pay advance ${formatPrice(b.advance_amount)}`}
                </button>
              )}
              {canCancel && (
                <button
                  disabled={busy}
                  onClick={() => setConfirming(true)}
                  className="flex-1 rounded-xl border border-walnut/20 py-2.5 text-sm font-semibold text-walnut transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
                >
                  {b.status === 'pending' ? 'Withdraw request' : 'Cancel booking'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
