import { createContext, useState } from 'react';

export const AuthContext = createContext();

// Read the saved session synchronously so protected pages don't flash a redirect on refresh
function loadSession() {
  try {
    const user = JSON.parse(localStorage.getItem('user'));
    const token = localStorage.getItem('token');
    return user && token ? { user, token } : { user: null, token: null };
  } catch {
    return { user: null, token: null };
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => loadSession().user);
  const [token, setToken] = useState(() => loadSession().token);

  const login = (userData, jwtToken) => {
    setUser(userData);
    setToken(jwtToken);
    localStorage.setItem('user', JSON.stringify(userData));
    localStorage.setItem('token', jwtToken);
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  };

  // Instantly update the user's name in memory
  const updateUserName = (newName) => {
    const updatedUser = { ...user, full_name: newName };
    setUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, updateUserName }}>
      {children}
    </AuthContext.Provider>
  );
}
