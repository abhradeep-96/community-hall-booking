import { useContext } from 'react';
import { Navigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';

// Usage: <ProtectedRoute><Page/></ProtectedRoute>   or   <ProtectedRoute roles={['ADMIN']}>...
export default function ProtectedRoute({ children, roles }) {
  const { user } = useContext(AuthContext);

  if (!user) return <Navigate to="/" replace state={{ needLogin: true }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}
