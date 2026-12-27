import { useState, useEffect, useContext } from 'react';
import { format } from 'date-fns';
import { AuthContext } from '../../context/AuthContext';
import { apiFetch } from '../../utils/api';
import { formatPrice } from '../../utils/hallHelpers';

const PAYMENT_BADGE = {
  paid: { label: 'Paid', cls: 'bg-sage-light text-sage-dark' },
  refund_pending: { label: 'Refund due', cls: 'bg-red-50 text-red-700' },
  refunded: { label: 'Refunded', cls: 'bg-walnut/10 text-walnut/70' },
  balance_received: { label: 'Received', cls: 'bg-sage-light text-sage-dark' },
};

const STATUS_BARS = [
  ['pending', 'Pending', 'bg-glow'],
  ['approved', 'Approved', 'bg-sage'],
  ['rejected', 'Rejected', 'bg-red-400'],
  ['cancelled', 'Cancelled', 'bg-walnut/30'],
];

function Stat({ label, value, hint, accent }) {
  return (
    <div className="rounded-2xl border border-walnut/10 bg-white p-5 shadow-sm">
      <p className="text-sm font-semibold text-sage-dark">{label}</p>
      <p className={`mt-1 font-serif text-3xl font-bold ${accent || 'text-walnut'}`}>{value}</p>
      <p className="text-xs text-walnut/50">{hint}</p>
    </div>
  );
}

function UsageBar({ pct }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-walnut/10">
        <div className="h-full rounded-full bg-sage" style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      <span className="w-9 text-right text-xs font-semibold text-walnut">{pct}%</span>
    </div>
  );
}

export default function Analytics() {
  const { token } = useContext(AuthContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/api/admin/analytics', token).then(setData).catch((err) => setError(err.message));
  }, [token]);

  if (error) return <p className="py-16 text-center text-walnut/70">{error}</p>;
  if (!data) return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/70" />)}</div>;

  const { summary: s, halls, monthly, transactions } = data;
  const maxRevenue = Math.max(...monthly.map((m) => m.revenue), 1);

  return (
    <section className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Stat label="Revenue collected" value={formatPrice(s.revenue_collected)} hint={`${formatPrice(s.advance_collected)} advances + ${formatPrice(s.balance_collected)} balances`} accent="text-glow-dark" />
        <Stat label="Balance outstanding" value={formatPrice(s.balance_outstanding)} hint="Approved bookings, due at the venue" />
        <Stat label="Approved bookings" value={s.approved} hint={`Worth ${formatPrice(s.approved_value)} in total`} />
        <Stat label="Pending requests" value={s.pending} hint="Waiting for a decision" />
        <Stat label="Refunds due" value={formatPrice(s.refunds_pending)} hint={`${formatPrice(s.refunded)} refunded so far`} accent={s.refunds_pending > 0 ? 'text-red-700' : undefined} />
      </div>

      <div className="grid gap-8 lg:grid-cols-5">
        {/* Monthly chart */}
        <div className="rounded-2xl border border-walnut/10 bg-white p-6 shadow-sm lg:col-span-3">
          <h2 className="font-serif text-xl font-bold text-walnut">Last 6 months</h2>
          <p className="mb-5 text-sm text-walnut/60">Revenue collected (bars) and requests received (numbers)</p>
          <div className="flex h-48 items-end gap-3">
            {monthly.map((m) => (
              <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end">
                <span className="mb-1 hidden text-xs font-semibold text-walnut sm:block">{m.revenue > 0 ? formatPrice(m.revenue) : ''}</span>
                <div className="w-full rounded-t-lg bg-gradient-to-t from-glow to-glow/60 transition-all" style={{ height: `${Math.max((m.revenue / maxRevenue) * 100, m.revenue > 0 ? 4 : 1)}%` }} title={formatPrice(m.revenue)} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 border-t border-walnut/10 pt-2">
            {monthly.map((m) => (
              <div key={m.month} className="flex-1 text-center">
                <p className="text-xs font-semibold text-walnut">{format(new Date(`${m.month}-01T00:00:00`), 'MMM')}</p>
                <p className="text-xs text-walnut/50">{m.bookings} req</p>
              </div>
            ))}
          </div>
        </div>

        {/* Status split */}
        <div className="rounded-2xl border border-walnut/10 bg-white p-6 shadow-sm lg:col-span-2">
          <h2 className="font-serif text-xl font-bold text-walnut">Requests by status</h2>
          <p className="mb-5 text-sm text-walnut/60">{s.total} request{s.total === 1 ? '' : 's'} in total</p>
          <ul className="space-y-4">
            {STATUS_BARS.map(([key, label, color]) => {
              const pct = s.total ? Math.round((s[key] / s.total) * 100) : 0;
              return (
                <li key={key}>
                  <div className="mb-1 flex justify-between text-sm"><span className="font-semibold text-walnut">{label}</span><span className="text-walnut/70">{s[key]} · {pct}%</span></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-walnut/10"><div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} /></div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Facility usage */}
      <div className="rounded-2xl border border-walnut/10 bg-white p-6 shadow-sm">
        <h2 className="font-serif text-xl font-bold text-walnut">Facility usage</h2>
        <p className="mb-4 text-sm text-walnut/60">Share of days booked (approved bookings only)</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-walnut/10 text-walnut/60">
                <th className="py-2 pr-4 font-semibold">Hall</th>
                <th className="py-2 pr-4 font-semibold">Approved</th>
                <th className="py-2 pr-4 font-semibold">Pending</th>
                <th className="py-2 pr-4 font-semibold">Revenue</th>
                <th className="py-2 pr-4 font-semibold">Last 30 days</th>
                <th className="py-2 font-semibold">Next 30 days</th>
              </tr>
            </thead>
            <tbody>
              {halls.map((h) => (
                <tr key={h.id} className="border-b border-walnut/5 last:border-0">
                  <td className="py-3 pr-4 font-semibold text-walnut">{h.name}{!h.is_active && <span className="ml-2 text-xs font-normal text-walnut/50">(hidden)</span>}</td>
                  <td className="py-3 pr-4">{h.approved_bookings}</td>
                  <td className="py-3 pr-4">{h.pending_bookings}</td>
                  <td className="py-3 pr-4 font-semibold text-glow-dark">{formatPrice(h.revenue)}</td>
                  <td className="py-3 pr-4"><UsageBar pct={h.usage_last_30} /></td>
                  <td className="py-3"><UsageBar pct={h.usage_next_30} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Transactions */}
      <div className="rounded-2xl border border-walnut/10 bg-white p-6 shadow-sm">
        <h2 className="font-serif text-xl font-bold text-walnut">Transaction log</h2>
        <p className="mb-4 text-sm text-walnut/60">Latest {transactions.length} payments (online advances and balances received at the venue)</p>
        {transactions.length === 0 ? (
          <p className="py-8 text-center text-walnut/60">No payments yet.</p>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-walnut/10 text-walnut/60">
                  <th className="py-2 pr-4 font-semibold">Date</th>
                  <th className="py-2 pr-4 font-semibold">Type</th>
                  <th className="py-2 pr-4 font-semibold">Booking</th>
                  <th className="py-2 pr-4 font-semibold">Citizen</th>
                  <th className="py-2 pr-4 font-semibold">Hall</th>
                  <th className="py-2 pr-4 font-semibold">Amount</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Reference</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => {
                  const badge = PAYMENT_BADGE[t.status];
                  return (
                    <tr key={`${t.kind}-${t.booking_id}`} className="border-b border-walnut/5 last:border-0">
                      <td className="whitespace-nowrap py-3 pr-4 text-walnut/70">{t.occurred_at ? format(new Date(t.occurred_at), 'd MMM yyyy') : '-'}</td>
                      <td className="py-3 pr-4">{t.kind}</td>
                      <td className="py-3 pr-4">#{t.booking_id}</td>
                      <td className="py-3 pr-4">{t.customer_name}</td>
                      <td className="py-3 pr-4">{t.hall_name}</td>
                      <td className="py-3 pr-4 font-semibold">{formatPrice(t.amount)}</td>
                      <td className="py-3 pr-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${badge?.cls}`}>{badge?.label || t.status}</span></td>
                      <td className="py-3 font-mono text-xs text-walnut/60">{t.reference || '-'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
