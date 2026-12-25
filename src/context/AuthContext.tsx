import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiClient } from '../lib/axios';

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  roles: string[];
  role: string;
  schoolId: string | null;
  schoolName: string | null;
  groupId: string;
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (accessToken: string, user: User) => void;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const end = () => setUser(null);
    const changed = (e: StorageEvent) => {
      if (e.key === 'shq_token' || e.key === null) {
        if (localStorage.getItem('shq_token')) window.location.reload();
        else end();
      }
    };
    window.addEventListener('storage', changed);
    window.addEventListener('veyho-session-ended', end);
    const initAuth = async () => {
      const token = localStorage.getItem('shq_token');
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await apiClient.get('/auth/me');
        if (token !== localStorage.getItem('shq_token')) return;
        if (
          res.data?.user &&
          (res.data.user.role === 'platform_owner' || res.data.user.roles.includes('platform_owner'))
        ) {
          setUser(res.data.user);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    void initAuth();
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('veyho-session-ended', end);
    };
  }, []);

  const checkAuth = async () => {
    try {
      const res = await apiClient.get('/auth/me');
      if (res.data && res.data.user) {
        // Double check platform owner role
        if (res.data.user.role === 'platform_owner' || res.data.user.roles.includes('platform_owner')) {
          setUser(res.data.user);
        } else {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const login = (accessToken: string, userData: User) => {
    localStorage.setItem('shq_token', accessToken);
    setUser(userData);
  };

  const logout = async () => {
    const token = localStorage.getItem('shq_token');
    try {
      await apiClient.post('/auth/logout', undefined, { timeout: 4000 });
    } catch {
      // ignore
    } finally {
      if (localStorage.getItem('shq_token') === token) {
        localStorage.removeItem('shq_token');
        localStorage.removeItem('shq_support_school_id');
        setUser(null);
      }
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, loading, login, logout, checkAuth }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
