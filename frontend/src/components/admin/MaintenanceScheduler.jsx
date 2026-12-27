import { useState, useEffect, useContext, useCallback, useMemo } from 'react';
import { AuthContext } from '../../context/AuthContext';
import Icon from '../Icons';
import { apiFetch } from '../../utils/api';
import { fmtDate, todayYmd } from '../../utils/bookingHelpers';

const REASONS = {
  maintenance: { label: 'Repairs / maintenance', cls: 'bg-glow-light text-glow-dark' },
  government: { label: 'Government use', cls: 'bg-walnut/10 text-walnut' },
};

export default function MaintenanceScheduler() {
  const { token } = useContext(AuthContext);
  const [halls, setHalls] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState({ hall_id: '', start_date: '', end_date: '', reason_type: 'maintenance', note: '' });
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflicts, setConflicts] = useState([]);
  const [notice, setNotice] = useState('');
  const [removingId, setRemovingId] = useState(null);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const load = useCallback(async () => {
    try {
      const [h, b] = await Promise.all([apiFetch('/api/admin/halls', token), apiFetch('/api/admin/maintenance', token)]);
      setHalls(h);
      setBlocks(b);
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const { upcoming, past } = useMemo(() => {
    const today = todayYmd();
    return {
      upcoming: blocks.filter((b) => b.end_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date)),
      past: blocks.filter((b) => b.end_date < today),
    };
  }, [blocks]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setConflicts([]);
    setNotice('');
    setIsSaving(true);
    try {
      const data = await apiFetch('/api/admin/maintenance', token, { method: 'POST', body: form });
      setNotice(data.message);
      setForm((f) => ({ ...f, start_date: '', end_date: '', note: '' }));
      await load();
    } catch (err) {
      setError(err.message);
      setConflicts(err.data?.conflicts || []);
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      const data = await apiFetch(`/api/admin/maintenance/${id}`, token, { method: 'DELETE' });
      setNotice(data.message);
      setRemovingId(null);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const BlockRow = ({ b, dim }) => (
    <li className={`rounded-2xl border border-walnut/10 bg-white p-4 ${dim ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-serif text-lg font-bold text-walnut">{b.hall_name}</p>
          <p className="flex items-center gap-1.5 text-sm text-walnut/80">
            <Icon name="calendar" className="h-4 w-4 text-sage-dark" />
            {b.start_date === b.end_date ? fmtDate(b.start_date) : `${fmtDate(b.start_date)} → ${fmtDate(b.end_date)}`}
          </p>
          {b.note && <p className="mt-1 text-sm text-walnut/70">{b.note}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${REASONS[b.reason_type]?.cls}`}>{REASONS[b.reason_type]?.label || b.reason_type}</span>
      </div>
      {!dim && (
        <div className="mt-3">
          {removingId === b.id ? (
            <div className="flex items-center gap-2 rounded-xl bg-cream p-2.5">
              <span className="flex-1 text-sm text-walnut">Open these dates for booking again?</span>
              <button onClick={() => remove(b.id)} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-red-700">Remove</button>
              <button onClick={() => setRemovingId(null)} className="rounded-lg border border-walnut/20 px-3 py-1.5 text-sm font-semibold text-walnut hover:bg-white">Keep</button>
            </div>
          ) : (
            <button onClick={() => setRemovingId(b.id)} className="flex items-center gap-1.5 text-sm font-semibold text-walnut/70 transition hover:text-red-700">
              <Icon name="trash" className="h-4 w-4" /> Remove block
            </button>
          )}
        </div>
      )}
    </li>
  );

  return (
    <section className="grid gap-8 lg:grid-cols-5">
      {/* Form */}
      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-walnut/10 bg-white p-6 shadow-sm lg:col-span-2 lg:self-start">
        <div>
          <h2 className="font-serif text-2xl font-bold text-walnut">Block dates</h2>
          <p className="text-sm text-walnut/70">Citizens won't be able to book these dates. They show as unavailable in the booking calendar.</p>
        </div>

        {notice && <div className="alert-success">{notice}</div>}
        {error && (
          <div className="alert-error">
            <p>{error}</p>
            {conflicts.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                {conflicts.map((c) => <li key={c.id}>Booking #{c.id} · {fmtDate(c.date)} · {c.customer} ({c.status})</li>)}
              </ul>
            )}
          </div>
        )}

        <div>
          <label className="field-label"><Icon name="building" className="h-5 w-5" />Hall</label>
          <div className="relative">
            <select className="field-input appearance-none pr-10" value={form.hall_id} onChange={set('hall_id')} required>
              <option value="">Choose a hall...</option>
              {halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </select>
            <Icon name="chevron" className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-walnut/60" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
          <div>
            <label className="field-label"><Icon name="calendar" className="h-5 w-5" />From</label>
            <input type="date" className="field-input" min={todayYmd()} value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value, end_date: f.end_date && f.end_date < e.target.value ? e.target.value : f.end_date }))} required />
          </div>
          <div>
            <label className="field-label"><Icon name="calendar" className="h-5 w-5" />To</label>
            <input type="date" className="field-input" min={form.start_date || todayYmd()} value={form.end_date} onChange={set('end_date')} required />
          </div>
        </div>

        <div>
          <label className="field-label">Reason</label>
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(REASONS).map(([value, r]) => (
              <button
                type="button" key={value} onClick={() => setForm((f) => ({ ...f, reason_type: value }))}
                className={`rounded-2xl border px-3 py-3 text-sm font-semibold transition ${form.reason_type === value ? 'border-walnut bg-walnut text-white' : 'border-walnut/20 bg-white text-walnut hover:border-sage'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="field-label">Note <span className="font-normal text-walnut/50">(optional)</span></label>
          <input className="field-input" value={form.note} onChange={set('note')} maxLength={255} placeholder="e.g. Roof repair, election duty" />
        </div>

        <button type="submit" disabled={isSaving} className="btn-primary">{isSaving ? 'Blocking...' : 'Block these dates'}</button>
      </form>

      {/* List */}
      <div className="lg:col-span-3">
        <h2 className="mb-4 font-serif text-2xl font-bold text-walnut">Blocked dates</h2>
        {isLoading ? (
          <div className="h-32 animate-pulse rounded-2xl bg-white/70" />
        ) : loadError ? (
          <p className="text-walnut/70">{loadError}</p>
        ) : upcoming.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-walnut/20 bg-white/60 py-12 text-center text-walnut/70">No upcoming blocks. All halls are open for booking.</div>
        ) : (
          <ul className="space-y-3">{upcoming.map((b) => <BlockRow key={b.id} b={b} />)}</ul>
        )}

        {past.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer text-sm font-semibold text-walnut/70">Past blocks ({past.length})</summary>
            <ul className="mt-3 space-y-3">{past.map((b) => <BlockRow key={b.id} b={b} dim />)}</ul>
          </details>
        )}
      </div>
    </section>
  );
}
