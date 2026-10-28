import { useState, useContext } from 'react';
import { AuthContext } from '../context/AuthContext';
import ModalShell from './ModalShell';
import Icon from './Icons';

export default function ProfileModal({ onClose }) {
  const { user, token, updateUserName } = useContext(AuthContext);
  const [newName, setNewName] = useState(user?.full_name || '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleUpdate = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const response = await fetch('http://localhost:5000/api/users/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ full_name: newName }),
      });
      const data = await response.json();
      if (response.ok) {
        updateUserName(newName);
        onClose();
      } else {
        setError(data.error);
      }
    } catch {
      setError('Failed to connect to the server.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <ModalShell title="Update Profile" subtitle={user?.email} onClose={onClose}>
      <form onSubmit={handleUpdate} className="space-y-5">
        {error && <div className="alert-error">{error}</div>}
        <div>
          <label className="field-label"><Icon name="user" className="h-5 w-5" />Full Name</label>
          <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} className="field-input" placeholder="Enter your real name" required />
        </div>
        <button type="submit" disabled={isLoading} className="btn-primary">{isLoading ? 'Saving...' : 'Save Name'}</button>
      </form>
    </ModalShell>
  );
}
