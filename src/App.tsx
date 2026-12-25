import { landing, permitted } from './access';
import { useLocation } from 'react-router-dom';
const Business = React.lazy(() => import('./pages/dashboard/Business'));
import { Subscriptions } from './pages/dashboard/Subscriptions';
import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Login } from './pages/login/Login';
import { DashboardLayout } from './pages/dashboard/DashboardLayout';
import { Operations } from './pages/dashboard/Operations';
import { Overview } from './pages/dashboard/Overview';
import { SchoolRegistry } from './pages/schools/SchoolRegistry';
import { SupportGrants } from './pages/support/SupportGrants';
import { SupportTickets } from './pages/support/SupportTickets';
import { PlatformNotifications } from './pages/notifications/PlatformNotifications';

// Protected Route Guard
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-zinc-500 font-mono text-xs">
        Loading Veyho...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!permitted(user?.role, pathname)) return <Navigate replace to={landing(user?.role)} />;
  return <>{children}</>;
};

// Route wrapper with layout
const LayoutWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <ProtectedRoute>
      <DashboardLayout>{children}</DashboardLayout>
    </ProtectedRoute>
  );
};

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <LayoutWrapper>
                <Overview />
              </LayoutWrapper>
            }
          />
          <Route
            path="/schools/:id?"
            element={
              <LayoutWrapper>
                <SchoolRegistry />
              </LayoutWrapper>
            }
          />
          <Route
            path="/notifications"
            element={
              <LayoutWrapper>
                <PlatformNotifications />
              </LayoutWrapper>
            }
          />
          <Route
            path="/support/tickets"
            element={
              <LayoutWrapper>
                <SupportTickets />
              </LayoutWrapper>
            }
          />
          <Route
            path="/support"
            element={
              <LayoutWrapper>
                <SupportGrants />
              </LayoutWrapper>
            }
          />
          <Route
            path="/operations"
            element={
              <LayoutWrapper>
                <Operations />
              </LayoutWrapper>
            }
          />
          <Route
            path="/subscriptions"
            element={
              <LayoutWrapper>
                <Subscriptions />
              </LayoutWrapper>
            }
          />
          {['billing', 'insights', 'team', 'settings', 'security'].map((page) => (
            <Route
              key={page}
              path={'/' + page}
              element={
                <LayoutWrapper>
                  <React.Suspense fallback="Loading...">
                    <Business key={page} page={page} />
                  </React.Suspense>
                </LayoutWrapper>
              }
            />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
