import { useState, useEffect, useContext } from 'react';
import DatePicker from 'react-datepicker';
import { isSameDay, format } from 'date-fns';
import 'react-datepicker/dist/react-datepicker.css';
import { AuthContext } from '../context/AuthContext';
import ModalShell from './ModalShell';
import Icon from './Icons';
import { formatPrice } from '../utils/hallHelpers';

// 6:00 AM -> 11:00 PM, hourly
const TIMES = Array.from({ length: 18 }, (_, i) => {
  const h = i + 6;
  return {
    value: `${String(h).padStart(2, '0')}:00`,
    label: `${String(((h + 11) % 12) + 1).padStart(2, '0')}:00 ${h < 12 ? 'AM' : 'PM'}`,
  };
});
const timeLabel = (v) => TIMES.find((t) => t.value === v)?.label || v;

// "2026-10-30" -> local Date (avoids the UTC off-by-one problem)
const parseLocalDate = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

function TimeSelect({ label, value, onChange }) {
  return (
    <div>
      <label className="field-label"><Icon name="clock" className="h-5 w-5" />{label}</label>
      <div className="relative">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="field-input appearance-none pr-10">
          {TIMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <Icon name="chevron" className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-walnut/60" />
      </div>
    </div>
  );
}

export default function BookingForm({ hall, onClose }) {
  const { user, token } = useContext(AuthContext);
  const [selectedDate, setSelectedDate] = useState(null);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('14:00');
  const [guests, setGuests] = useState('');
  const [bookedDates, setBookedDates] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    fetch(`http://localhost:5000/api/bookings/${hall.id}`)
      .then((res) => res.json())
      .then((dates) => setBookedDates(Array.isArray(dates) ? dates.map(parseLocalDate) : []))
      .catch((err) => console.error('Failed to fetch booked dates:', err))
      .finally(() => setIsLoading(false));
  }, [hall.id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!user) return setErrorMessage('You must be logged in to book a hall.');
    if (!selectedDate) return setErrorMessage('Please select an event date.');
    if (endTime <= startTime) return setErrorMessage('End time must be after the start time.');
    const guestCount = parseInt(guests, 10);
    if (!guestCount || guestCount < 1) return setErrorMessage('Please enter the number of expected guests.');
    if (guestCount > hall.capacity) return setErrorMessage(`This hall holds up to ${hall.capacity} guests.`);

    setIsSubmitting(true);
    try {
      const response = await fetch('http://localhost:5000/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          hall_id: hall.id,
          customer_name: user.full_name || user.email,
          booking_date: format(selectedDate, 'yyyy-MM-dd'),
          start_time: startTime,
          end_time: endTime,
          guests: guestCount,
        }),
      });
      const result = await response.json();
      if (response.ok) setIsSuccess(true);
      else setErrorMessage(result.error || 'Booking failed. Please try again.');
    } catch (error) {
      console.error('Booking error:', error);
      setErrorMessage('Failed to connect to the server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /* ---------- Success screen ---------- */
  if (isSuccess) {
    const rows = [
      ['Venue', hall.name],
      ['Date', format(selectedDate, 'EEEE, d MMMM yyyy')],
      ['Time', `${timeLabel(startTime)} – ${timeLabel(endTime)}`],
      ['Guests', guests],
    ];
    return (
      <ModalShell title="Booking Confirmed!" subtitle="Your reservation is secured." onClose={onClose} headerClass="bg-sage-dark">
        <div className="space-y-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-sage-light text-sage-dark">
            <Icon name="check" className="h-8 w-8" />
          </div>
          <div className="space-y-3 rounded-2xl border border-walnut/10 bg-cream p-5 text-left">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-walnut/10 pb-2">
                <span className="text-sm text-walnut/60">{k}</span>
                <span className="text-right text-sm font-semibold text-walnut">{v}</span>
              </div>
            ))}
            <div className="flex justify-between pt-1">
              <span className="text-sm text-walnut/60">Total price</span>
              <span className="text-lg font-bold text-glow">{formatPrice(hall.price_per_day)}</span>
            </div>
          </div>
          <button onClick={onClose} className="btn-secondary">Done</button>
        </div>
      </ModalShell>
    );
  }

  /* ---------- Booking form ---------- */
  return (
    <ModalShell title="Reserve Your Space" subtitle="Check availability and book instantly." onClose={onClose} maxWidth="max-w-lg">
      {isLoading ? (
        <p className="my-8 animate-pulse text-center text-walnut/60">Loading availability...</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex items-center justify-between rounded-2xl bg-sage-light px-4 py-3">
            <span className="font-serif text-lg font-bold text-walnut">{hall.name}</span>
            <span className="text-sm text-walnut/70">
              <span className="font-bold text-glow">{formatPrice(hall.price_per_day)}</span> / day
            </span>
          </div>

          {errorMessage && <div className="alert-error">{errorMessage}</div>}

          <div>
            <label className="field-label"><Icon name="calendar" className="h-5 w-5" />Date of Event</label>
            <div className="gh-calendar">
              <DatePicker
                inline
                selected={selectedDate}
                onChange={setSelectedDate}
                minDate={new Date()}
                excludeDates={bookedDates}
                dayClassName={(d) => (bookedDates.some((b) => isSameDay(b, d)) ? 'booked-day' : undefined)}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-walnut/70">
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full bg-sage-light ring-1 ring-sage" />Available</span>
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full bg-walnut/10" /><s>Booked</s></span>
              <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full bg-glow" />Your date</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <TimeSelect label="Start Time" value={startTime} onChange={setStartTime} />
            <TimeSelect label="End Time" value={endTime} onChange={setEndTime} />
          </div>

          <div>
            <label className="field-label"><Icon name="users" className="h-5 w-5" />Expected Guests</label>
            <input
              type="number"
              min="1"
              max={hall.capacity}
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
              placeholder="e.g., 150"
              className="field-input"
            />
            <p className="mt-2 text-xs text-walnut/60">Maximum capacity: {hall.capacity} guests</p>
          </div>

          <button type="submit" disabled={isSubmitting} className="btn-primary">
            {isSubmitting ? 'Booking...' : 'Check Availability & Book'}
          </button>
        </form>
      )}
    </ModalShell>
  );
}
