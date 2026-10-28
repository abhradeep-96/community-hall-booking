import { useState, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import ModalShell from './ModalShell';
import Icon from './Icons';
import logoIcon from '../assets/logo-icon.png';

export default function LoginModal({ onClose }) {
  const { login } = useContext(AuthContext);

  const [step, setStep] = useState(1); // 1: Email, 2: OTP
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleRequestOTP = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const response = await fetch('http://localhost:5000/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (response.ok) {
        setMessage(`OTP sent to ${email}`);
        setStep(2);
      } else {
        setError(data.error);
      }
    } catch {
      setError('Failed to connect to the server.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const response = await fetch('http://localhost:5000/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      });
      const data = await response.json();
      if (response.ok) {
        login(data.user, data.token);
        onClose();
      } else {
        setError(data.error);
      }
    } catch {
      setError('Failed to verify OTP.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ModalShell title="Welcome to GatherHall" subtitle="Sign in with a one-time code. No password needed." onClose={onClose}>
      <div className="space-y-5">
        <img src={logoIcon} alt="" className="mx-auto h-12 w-auto" />
        {error && <div className="alert-error">{error}</div>}
        {message && <div className="alert-success">{message}</div>}

        {step === 1 ? (
          <form onSubmit={handleRequestOTP} className="space-y-5">
            <div>
              <label className="field-label"><Icon name="mail" className="h-5 w-5" />Email Address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" placeholder="you@example.com" required />
            </div>
            <button type="submit" disabled={isLoading} className="btn-primary">{isLoading ? 'Sending...' : 'Send OTP'}</button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOTP} className="space-y-5">
            <div>
              <label className="field-label">Enter 6-Digit OTP</label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                className="field-input text-center text-2xl tracking-[0.5em]"
                required
              />
            </div>
            <button type="submit" disabled={isLoading} className="btn-primary">{isLoading ? 'Verifying...' : 'Verify & Login'}</button>
            <button type="button" onClick={() => { setStep(1); setOtp(''); setMessage(''); setError(''); }} className="w-full text-sm font-semibold text-sage-dark hover:underline">
              Use a different email
            </button>
          </form>
        )}
      </div>
    </ModalShell>
  );
}
