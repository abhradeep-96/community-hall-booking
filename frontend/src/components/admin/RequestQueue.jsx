import { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { AuthContext } from '../../context/AuthContext';
import Icon from '../Icons';
import { apiFetch } from '../../utils/api';
import { formatPrice } from '../../utils/hallHelpers';
import { fmtDate, fmtTime, isPastDate, displayStatus, STATUS_META } from '../../utils/bookingHelpers';

const FILTERS = [
  { id: 'pending', label: 'Needs action', test: (b) => b.status === 'pending' },
  { id: 'approved', label: 'Approved', test: (b) => b.status === 'approved' },
  { id: 'rejected', label: 'Rejected', test: (b) => b.status === 'rejected' },
  { id: 'cancelled', label: 'Cancelled', test: (b) => b.status === 'cancelled' },
  { id: 'balance', label: 'Balance due', test: (b) => b.status === 'approved' && !b.balance_received_at && b.total_amount > b.advance_amount },
  { id: 'refunds', label: 'Refunds due', test: (b) => b.payment_status === 'refund_pending' },
  { id: 'all', label: 'All', test: () => true },
];

const METHODS = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['other', 'Other']];
const METHOD_LABEL = Object.fromEntries(METHODS);

const PAYMENT_BADGE = {
  paid: { label: 'Advance paid', cls: 'bg-sage-light text-sage-dark' },
  unpaid: { label: 'Advance unpaid', cls: 'bg-glow-light text-glow-dark' },
  refund_pending: { label: 'Refund due', cls: 'bg-red-50 text-red-700' },
  refunded: { label: 'Refunded', cls: 'bg-walnut/10 text-walnut/70' },
};

export default function RequestQueue() {
  const { token } = useContext(AuthContext);
  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('pending');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [balanceFor, setBalanceFor] = useState(null);
  const [method, setMethod] = useState('cash');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    try {
      setBookings(await apiFetch('/api/admin/bookings', token));
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.id, bookings.filter(f.test).length])),
    [bookings]
  );

  const visible = useMemo(() => {
    const active = FILTERS.find((f) => f.id === filter);
    const q = query.trim().toLowerCase();
    const list = bookings.filter((b) => {
      if (!active.test(b)) return false;
      if (!q) return true;
      return `${b.hall_name} ${b.customer_name} ${b.customer_email || ''} #${b.id} ${fmtDate(b.booking_date)}`.toLowerCase().includes(q);
    });
    // Queue: soonest event first. Everything else: newest first (already ordered by the server)
    return filter === 'pending' ? [...list].sort((a, b) => a.booking_date.localeCompare(b.booking_date)) : list;
  }, [bookings, filter, query]);

  const act = async (b, action, body, httpMethod = 'POST') => {
    setBusyId(b.id);
    try {
      const data = await apiFetch(`/api/admin/bookings/${b.id}/${action}`, token, { method: httpMethod, body });
      setNotice({ type: 'success', text: data.message });
      setRejectingId(null);
      setBalanceFor(null);
      setReason('');
      await load();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section>
      {notice && (
        <div className={`mb-6 flex items-start justify-between gap-3 ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="x" className="h-4 w-4" /></button>
        </div>
      )}

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter requests">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                filter === f.id ? 'border-walnut bg-walnut text-white' : 'border-walnut/20 bg-white text-walnut hover:border-sage hover:bg-sage-light'
              }`}
            >
              {f.label} <span className={filter === f.id ? 'text-white/70' : 'text-walnut/50'}>({counts[f.id]})</span>
            </button>
          ))}
        </div>
        <div className="flex w-full max-w-sm items-center gap-3 rounded-full border border-walnut/10 bg-white px-5 py-2.5 shadow-sm focus-within:ring-2 focus-within:ring-sage/50">
          <Icon name="search" className="h-5 w-5 text-walnut/50" />
          <input
            type="text" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, hall, #id..." aria-label="Search requests"
            className="flex-1 bg-transparent text-walnut placeholder:text-walnut/40 focus:outline-none"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-4">{[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-white/70" />)}</div>
      ) : loadError ? (
        <p className="py-16 text-center text-walnut/70">{loadError}</p>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-walnut/20 bg-white/60 py-16 text-center text-walnut/70">
          {query ? 'No requests match your search.' : filter === 'pending' ? 'All caught up. No requests need action.' : 'Nothing here.'}
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((b) => {
            const status = displayStatus(b);
            const pay = PAYMENT_BADGE[b.payment_status] || PAYMENT_BADGE.unpaid;
            const past = isPastDate(b.booking_date);
            const busy = busyId === b.id;
            const canApprove = b.status === 'pending' && b.payment_status === 'paid' && !past;
            return (
              <article key={b.id} className="rounded-2xl border border-walnut/10 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-serif text-xl font-bold text-walnut">{b.hall_name}</h3>
                      <span className="text-xs text-walnut/50">#{b.id}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_META[status]?.cls}`}>{STATUS_META[status]?.label}</span>
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${pay.cls}`}>{pay.label}</span>
                    </div>
                    <p className="text-sm text-walnut">
                      <span className="font-semibold">{b.customer_name}</span>
                      {b.customer_email && <span className="text-walnut/60"> · {b.customer_email}</span>}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-walnut/80">
                      <span className="flex items-center gap-1.5"><Icon name="calendar" className="h-4 w-4 text-sage-dark" />{fmtDate(b.booking_date)}</span>
                      {b.start_time && <span className="flex items-center gap-1.5"><Icon name="clock" className="h-4 w-4 text-sage-dark" />{fmtTime(b.start_time)} – {fmtTime(b.end_time)}</span>}
                      {b.guests && <span className="flex items-center gap-1.5"><Icon name="users" className="h-4 w-4 text-sage-dark" />{b.guests} guests</span>}
                    </p>
                    <p className="text-sm text-walnut/80">
                      Total <span className="font-bold text-walnut">{formatPrice(b.total_amount)}</span> · Advance <span className="font-bold text-walnut">{formatPrice(b.advance_amount)}</span>
                    </p>
                    {b.status === 'approved' && b.total_amount > b.advance_amount && (
                      <p className="text-sm text-walnut/80">
                        Balance <span className="font-bold text-walnut">{formatPrice(b.total_amount - b.advance_amount)}</span> ·{' '}
                        {b.balance_received_at ? (
                          <span className="font-semibold text-sage-dark">received ({METHOD_LABEL[b.balance_method] || 'paid'}, {format(new Date(b.balance_received_at), 'd MMM yyyy')})</span>
                        ) : (
                          <span className="font-semibold text-glow-dark">due at the venue</span>
                        )}
                      </p>
                    )}
                    {b.admin_note && <p className="text-sm text-walnut/70"><span className="font-semibold">Note:</span> {b.admin_note}</p>}
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 lg:w-60">
                    {b.status === 'pending' && rejectingId !== b.id && (
                      <>
                        <button
                          disabled={busy || !canApprove}
                          onClick={() => act(b, 'approve')}
                          title={canApprove ? '' : past ? 'This date has passed' : 'Waiting for the citizen to pay the advance'}
                          className="rounded-xl bg-sage-dark py-2.5 text-sm font-bold text-white transition hover:bg-sage disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busy ? 'Please wait...' : canApprove ? 'Approve request' : past ? 'Date passed' : 'Awaiting advance'}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => { setRejectingId(b.id); setReason(''); }}
                          className="rounded-xl border border-walnut/20 py-2.5 text-sm font-semibold text-walnut transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {b.status === 'pending' && rejectingId === b.id && (
                      <div className="rounded-xl bg-cream p-3">
                        <label className="mb-1 block text-xs font-semibold text-walnut/70" htmlFor={`reason-${b.id}`}>Reason (shown to the citizen)</label>
                        <textarea
                          id={`reason-${b.id}`} rows={2} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)}
                          placeholder="e.g. Hall is reserved for an official event"
                          className="field-input !rounded-xl !px-3 !py-2 text-base sm:text-sm"
                        />
                        {b.payment_status === 'paid' && <p className="mt-1 text-xs text-walnut/60">The advance will be marked for refund.</p>}
                        <div className="mt-2 flex gap-2">
                          <button disabled={busy} onClick={() => act(b, 'reject', { reason })} className="flex-1 rounded-xl bg-red-600 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60">
                            Confirm reject
                          </button>
                          <button onClick={() => setRejectingId(null)} className="flex-1 rounded-xl border border-walnut/20 py-2 text-sm font-semibold text-walnut hover:bg-white">Back</button>
                        </div>
                      </div>
                    )}

                    {b.status === 'approved' && b.total_amount > b.advance_amount && (
                      b.balance_received_at ? (
                        <button
                          disabled={busy}
                          onClick={() => act(b, 'balance', undefined, 'DELETE')}
                          className="text-sm font-semibold text-walnut/60 underline transition hover:text-red-700 disabled:opacity-50"
                        >
                          Undo "balance received"
                        </button>
                      ) : balanceFor === b.id ? (
                        <div className="rounded-xl bg-cream p-3">
                          <p className="mb-2 text-xs font-semibold text-walnut/70">How was the {formatPrice(b.total_amount - b.advance_amount)} paid?</p>
                          <div className="grid grid-cols-4 gap-1.5">
                            {METHODS.map(([value, label]) => (
                              <button
                                key={value} type="button" onClick={() => setMethod(value)}
                                className={`rounded-lg border py-1.5 text-xs font-semibold transition ${method === value ? 'border-walnut bg-walnut text-white' : 'border-walnut/20 bg-white text-walnut hover:border-sage'}`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <div className="mt-2 flex gap-2">
                            <button disabled={busy} onClick={() => act(b, 'balance', { method })} className="flex-1 rounded-xl bg-sage-dark py-2 text-sm font-bold text-white transition hover:bg-sage disabled:opacity-60">Confirm</button>
                            <button onClick={() => setBalanceFor(null)} className="flex-1 rounded-xl border border-walnut/20 py-2 text-sm font-semibold text-walnut hover:bg-white">Back</button>
                          </div>
                        </div>
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() => { setBalanceFor(b.id); setMethod('cash'); }}
                          className="rounded-xl bg-sage-dark py-2.5 text-sm font-bold text-white transition hover:bg-sage disabled:opacity-60"
                        >
                          Mark balance received
                        </button>
                      )
                    )}

                    {b.payment_status === 'refund_pending' && (
                      <button
                        disabled={busy}
                        onClick={() => act(b, 'refunded')}
                        className="rounded-xl bg-glow py-2.5 text-sm font-bold text-white transition hover:bg-glow-dark disabled:opacity-60"
                      >
                        Mark refund processed
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
