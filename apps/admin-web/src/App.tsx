
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { UsersPage } from './pages/UsersPage';
import { colors } from './theme/colors';
import { LiveMapPage } from './pages/LiveMapPage';
import { ComplaintsPage } from './pages/ComplaintsPage';
import { ComplaintDetailPage } from './pages/ComplaintDetailPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { RoutesPage } from './pages/RoutesPage';
import { RouteDetailPage } from './pages/RouteDetailPage';
import WastePrediction from './pages/WastePrediction';
import { SmartBinsPage } from './pages/SmartBinsPage';
import { AreasPage } from './pages/AreasPage';
import { BinReportPublicPage } from './pages/BinReportPublicPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, initializing } = useAuth();

  if (initializing)
    return (
      <div style={{ padding: 40, color: colors.textSecondary }}>
        Loading…
      </div>
    );

  if (!user) return <Navigate to="/login" replace />;

  return <>{children}</>;
}

function LoginRoute() {
  const { user, initializing } = useAuth();

  if (initializing)
    return <div style={{ padding: 40 }}>Loading…</div>;

  if (user) return <Navigate to="/" replace />;

  return <LoginPage />;
}

function AdminRoutes() {
  return (
        <Routes>
          <Route path="/login" element={<LoginRoute />} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="complaints" element={<ComplaintsPage />} />
            <Route path="complaints/:id" element={<ComplaintDetailPage />} />
            <Route path="users" element={<UsersPage />} />
            <Route path="routes" element={<RoutesPage />} />
            <Route path="routes/:id" element={<RouteDetailPage />} />
            <Route path="announcements" element={<AnnouncementsPage />} />
            <Route path="live-map" element={<LiveMapPage />} />
            <Route path="/waste-prediction" element={<WastePrediction />} />
            <Route path="smart-bins" element={<SmartBinsPage />} />
            <Route path="areas" element={<AreasPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/report/bin/:publicId" element={<BinReportPublicPage />} />
        <Route path="*" element={<AuthProvider><AdminRoutes /></AuthProvider>} />
      </Routes>
    </BrowserRouter>
  );
}
