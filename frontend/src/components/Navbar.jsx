import { useState, useContext, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import Icon from './Icons';
import logoIcon from '../assets/logo-icon.png';

export default function Navbar({ onOpenLogin, onOpenProfile, onOpenMap }) {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close the dropdown when clicking anywhere outside it
  useEffect(() => {
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const initial = (user?.full_name || user?.email || '').trim().charAt(0).toUpperCase();
  const choose = (fn) => () => { setMenuOpen(false); fn(); };

  return (
    <header className="sticky top-0 z-40 border-b border-walnut/5 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:h-20 sm:px-6">
        <Link to="/" className="flex items-center gap-2 sm:gap-3" aria-label="GatherHall home">
          <img src={logoIcon} alt="GatherHall logo" className="h-8 w-auto sm:h-10" />
          <span className="font-serif text-2xl font-bold tracking-tight text-walnut sm:text-3xl">
            Gather<span className="text-glow">Hall</span>
          </span>
        </Link>

        <div className="flex items-center gap-1 sm:gap-3">
          <button
            onClick={onOpenMap}
            title="View halls on map"
            aria-label="View halls on map"
            className="flex h-11 w-11 items-center justify-center rounded-full text-walnut transition hover:bg-walnut/10"
          >
            <Icon name="pin" className="h-6 w-6" />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex items-center gap-2 rounded-full border border-walnut/20 bg-white py-1.5 pl-3 pr-1.5 text-walnut shadow-sm transition hover:shadow-md sm:gap-3 sm:py-2 sm:pl-4 sm:pr-2"
            >
              <Icon name="menu" className="h-5 w-5" />
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sage font-bold text-white">
                {user && initial ? initial : <Icon name="user" className="h-5 w-5" />}
              </span>
            </button>

            {menuOpen && (
              <div role="menu" className="absolute right-0 top-14 w-64 animate-pop overflow-hidden rounded-2xl border border-walnut/10 bg-white py-2 shadow-xl">
                {user ? (
                  <>
                    <div className="border-b border-walnut/10 px-4 pb-3 pt-2">
                      <p className="text-xs text-walnut/60">Signed in as</p>
                      <p className="truncate font-semibold text-walnut">{user.full_name || user.email}</p>
                    </div>
                    {user.role === 'ADMIN' && (
                      <button onClick={choose(() => navigate('/admin'))} className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-glow-dark transition hover:bg-glow-light">
                        <Icon name="building" className="h-4 w-4" /> Admin Console
                      </button>
                    )}
                    <button onClick={choose(() => navigate('/dashboard'))} className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-walnut transition hover:bg-sage-light">
                      <Icon name="calendar" className="h-4 w-4 text-sage-dark" /> My Dashboard
                    </button>
                    <button onClick={choose(onOpenProfile)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-walnut transition hover:bg-sage-light">
                      <Icon name="edit" className="h-4 w-4 text-sage-dark" /> Edit profile
                    </button>
                    <button onClick={choose(() => { navigate('/'); logout(); })} className="flex w-full items-center gap-3 px-4 py-3 text-left text-walnut transition hover:bg-sage-light">
                      <Icon name="logout" className="h-4 w-4 text-sage-dark" /> Log out
                    </button>
                  </>
                ) : (
                  <button onClick={choose(onOpenLogin)} className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-walnut transition hover:bg-sage-light">
                    <Icon name="user" className="h-4 w-4 text-sage-dark" /> Log in / Sign up
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
