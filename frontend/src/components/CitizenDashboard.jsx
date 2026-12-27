import { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import BookingCard from './BookingCard';
import Icon from './Icons';
import { API, authHeaders, downloadFile } from '../utils/api';
import { payAdvance } from '../utils/payment';
import { fmtDate, displayStatus, isPastDate, STATUS_META } from '../utils/bookingHelpers';

const TABS = [
  { id: 'requests', label: 'Active Requests', hint: 'Pending or rejected' },
  { id: 'upcoming', label: 'Upcoming Reservations', hint: 'Approved events' },
  { id: 'history', label: 'Booking History', hint: 'Past & cancelled' },
];

const HISTORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'expired', label: 'Expired' },
];

const EMPTY = {
  requests: 'No active requests. Pick a hall and send your first booking request!',
  upcoming: 'No upcoming reservations yet. Approved bookings will appear here.',
  history: 'Nothing in your history yet.',
};

export default function CitizenDashboard() {
  const { user, token, logout } = useContext(AuthContext);
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('requests');
  const [query, setQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState('all');
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null); // { type: 'success' | 'error', text }

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/bookings/my`, { headers: authHeaders(token) });
      if (res.status === 401 || res.status === 403) { navigate('/'); logout(); return; } // token expired
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setBookings(data);
      setLoadError('');
    } catch (err) {
      console.error('Dashboard load error:', err);
      setLoadError('We could not load your bookings. Please make sure the backend is running.');
    } finally {
      setIsLoading(false);
    }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  // Refresh every minute so auto-released requests and payment countdowns stay current
  useEffect(() => {
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
  }, [load]);

  // Sort every booking into one of the three tabs
  const groups = useMemo(() => {
    const requests = [], upcoming = [], history = [];
    for (const b of bookings) {
      if (b.status === 'cancelled' || isPastDate(b.booking_date)) history.push(b);
      else if (b.status === 'approved') upcoming.push(b);
      else requests.push(b); // pending or rejected, still in the future
    }
    const soonest = (a, b) => a.booking_date.localeCompare(b.booking_date);
    requests.sort(soonest);
    upcoming.sort(soonest);
    return { requests, upcoming, history }; // history already newest first
  }, [bookings]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups[tab].filter((b) => {
      const status = displayStatus(b);
      if (tab === 'history' && historyFilter !== 'all' && status !== historyFilter) return false;
      if (!q) return true;
      const haystack = `${b.hall_name} ${fmtDate(b.booking_date)} ${STATUS_META[status]?.label} #${b.id}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [groups, tab, query, historyFilter]);

  const handleCancel = async (b) => {
    setBusyId(b.id);
    try {
      const res = await fetch(`${API}/api/bookings/${b.id}/cancel`, { method: 'POST', headers: authHeaders(token) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not cancel the booking.');
      setNotice({ type: 'success', text: data.message });
      await load();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (kind, b) => {
    setBusyId(b.id);
    try {
      await downloadFile(`/api/bookings/${b.id}/${kind}`, token, `GatherHall-${kind}-${b.id}.pdf`);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const handlePay = async (b) => {
    setBusyId(b.id);
    try {
      const outcome = await payAdvance(b.id, token);
      if (outcome === 'paid') setNotice({ type: 'success', text: 'Advance received! Your request is now awaiting admin approval.' });
      await load();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setBusyId(null);
    }
  };

  const firstName = (user?.full_name || user?.email || 'there').split(/[\s@]/)[0];

  return (
    <main className="min-h-screen bg-gradient-to-br from-sage/20 via-cream to-glow/10 pb-16 pt-10">
      <div className="mx-auto max-w-6xl px-6">
        {/* Header */}
        <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-serif text-3xl font-bold text-walnut sm:text-4xl">Hello, {firstName}</h1>
            <p className="mt-1 text-walnut/70">Track your requests, manage upcoming events and review your booking history.</p>
          </div>
          <Link to="/" className="self-start rounded-full bg-glow px-6 py-3 font-bold text-white shadow-lg shadow-glow/30 transition hover:bg-glow-dark md:self-auto">
            Book a hall
          </Link>
        </div>

        {/* Summary cards double as tabs */}
        <div className="mb-8 grid gap-4 sm:grid-cols-3" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-2xl border p-5 text-left transition ${
                tab === t.id
                  ? 'border-walnut bg-walnut text-white shadow-lg'
                  : 'border-walnut/10 bg-white text-walnut hover:border-sage hover:shadow-md'
              }`}
            >
              <p className={`text-sm font-semibold ${tab === t.id ? 'text-white/80' : 'text-sage-dark'}`}>{t.label}</p>
              <p className="mt-1 font-serif text-4xl font-bold">{groups[t.id].length}</p>
              <p className={`text-xs ${tab === t.id ? 'text-white/60' : 'text-walnut/50'}`}>{t.hint}</p>
            </button>
          ))}
        </div>

        {notice && (
          <div className={`mb-6 flex items-start justify-between gap-3 ${notice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="x" className="h-4 w-4" /></button>
          </div>
        )}

        {/* Search + history filters */}
        <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex w-full max-w-md items-center gap-3 rounded-full border border-walnut/10 bg-white px-5 py-2.5 shadow-sm focus-within:ring-2 focus-within:ring-sage/50">
            <Icon name="search" className="h-5 w-5 text-walnut/50" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by hall, date or status..."
              aria-label="Search bookings"
              className="flex-1 bg-transparent text-walnut placeholder:text-walnut/40 focus:outline-none"
            />
          </div>
          {tab === 'history' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter history">
              {HISTORY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setHistoryFilter(f.id)}
                  className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                    historyFilter === f.id ? 'border-walnut bg-walnut text-white' : 'border-walnut/20 bg-white text-walnut hover:border-sage hover:bg-sage-light'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* List */}
        {isLoading ? (
          <div className="grid gap-6 md:grid-cols-2">
            {[0, 1].map((i) => <div key={i} className="h-56 animate-pulse rounded-2xl bg-white/70" />)}
          </div>
        ) : loadError ? (
          <p className="py-16 text-center text-walnut/70">{loadError}</p>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-walnut/20 bg-white/60 py-16 text-center">
            <p className="text-walnut/70">{query || historyFilter !== 'all' ? 'No bookings match your search.' : EMPTY[tab]}</p>
            {tab !== 'history' && !query && (
              <Link to="/" className="mt-4 inline-block font-semibold text-glow-dark hover:underline">Browse halls →</Link>
            )}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {visible.map((b) => (
              <BookingCard key={b.id} booking={b} busy={busyId === b.id} onCancel={handleCancel} onPay={handlePay} onDownload={handleDownload} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
