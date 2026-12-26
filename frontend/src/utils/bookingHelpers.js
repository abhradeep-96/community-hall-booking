import { format } from 'date-fns';

// "2026-10-30" -> local Date (avoids the UTC off-by-one problem)
export const parseLocalDate = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const todayYmd = () => format(new Date(), 'yyyy-MM-dd');

export const fmtDate = (s) => format(parseLocalDate(s), 'EEE, d MMM yyyy');

// "14:00:00" -> "2:00 PM"
export const fmtTime = (t) => {
  if (!t) return '';
  const [h, m] = String(t).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const isPastDate = (s) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parseLocalDate(s) < today;
};

export const STATUS_META = {
  pending: { label: 'Pending approval', cls: 'bg-glow-light text-glow-dark' },
  approved: { label: 'Approved', cls: 'bg-sage-light text-sage-dark' },
  rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700' },
  cancelled: { label: 'Cancelled', cls: 'bg-walnut/10 text-walnut/70' },
  completed: { label: 'Completed', cls: 'bg-walnut/10 text-walnut' },
  expired: { label: 'Expired', cls: 'bg-walnut/10 text-walnut/70' },
};

// What the badge should say once the date is taken into account
export function displayStatus(b) {
  if (b.status === 'approved' && isPastDate(b.booking_date)) return 'completed';
  if (b.status === 'pending' && isPastDate(b.booking_date)) return 'expired';
  return b.status;
}
