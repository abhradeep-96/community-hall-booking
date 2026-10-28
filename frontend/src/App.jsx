import { useState } from 'react';
import Navbar from './components/Navbar';
import FacilityCatalog from './components/FacilityCatalog';
import LoginModal from './components/LoginModal';
import ProfileModal from './components/ProfileModal';

export default function App() {
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);

  return (
    <div className="min-h-screen bg-cream">
      <Navbar
        onOpenLogin={() => setIsLoginOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenMap={() => setIsMapOpen(true)}
      />

      <FacilityCatalog isMapOpen={isMapOpen} onCloseMap={() => setIsMapOpen(false)} />

      {isLoginOpen && <LoginModal onClose={() => setIsLoginOpen(false)} />}
      {isProfileOpen && <ProfileModal onClose={() => setIsProfileOpen(false)} />}
    </div>
  );
}
