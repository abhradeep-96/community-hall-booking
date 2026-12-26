import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import FacilityCatalog from './components/FacilityCatalog';
import CitizenDashboard from './components/CitizenDashboard';
import AdminDashboard from './components/admin/AdminDashboard';
import ProtectedRoute from './components/ProtectedRoute';
import LoginModal from './components/LoginModal';
import ProfileModal from './components/ProfileModal';
import DemoCheckout from './components/DemoCheckout';

function AppShell() {
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // A protected page sends logged-out visitors home with { needLogin: true } -> open the login popup
  useEffect(() => {
    if (location.state?.needLogin) {
      setIsLoginOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location, navigate]);

  return (
    <div className="min-h-screen bg-cream">
      <Navbar
        onOpenLogin={() => setIsLoginOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenMap={() => setIsMapOpen(true)}
      />

      <Routes>
        <Route path="/" element={<FacilityCatalog isMapOpen={isMapOpen} onCloseMap={() => setIsMapOpen(false)} />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <CitizenDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {isLoginOpen && <LoginModal onClose={() => setIsLoginOpen(false)} />}
      {isProfileOpen && <ProfileModal onClose={() => setIsProfileOpen(false)} />}
      <DemoCheckout />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
