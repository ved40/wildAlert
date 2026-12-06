import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Report from './pages/Report.jsx';
import Track from './pages/Track.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Admin from './pages/Admin.jsx';
import AdminSurvey from './pages/AdminSurvey.jsx';
import Survey from './pages/Survey.jsx';
import Impact from './pages/Impact.jsx';
import Privacy from './pages/Privacy.jsx';
import AdminFieldLog from './pages/AdminFieldLog.jsx';
import { Forbidden, NotFound } from './components/ErrorPage.jsx';

function roleHome(user) {
  if (!user) return '/';
  if (user.role === 'admin') return '/admin';
  if (user.role === 'rescuer' || user.role === 'vet') return '/dashboard';
  return '/';
}

function Protected({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="text-center text-stone-500">Loading…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Forbidden />;
  return children;
}

function HomeRoute() {
  const { user, loading } = useAuth();
  if (loading) return <p className="text-center text-stone-500">Loading…</p>;
  if (user && user.role !== 'reporter') return <Navigate to={roleHome(user)} replace />;
  return <Report />;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="text-center text-stone-500">Loading…</p>;
  if (user) return <Navigate to={roleHome(user)} replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomeRoute />} />
        <Route path="track" element={<Track />} />
        <Route path="track/:code" element={<Track />} />
        <Route path="login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route
          path="dashboard"
          element={<Protected roles={['rescuer', 'vet']}><Dashboard /></Protected>}
        />
        <Route path="admin" element={<Protected roles={['admin']}><Admin /></Protected>} />
        <Route path="admin/survey" element={<Protected roles={['admin']}><AdminSurvey /></Protected>} />
        <Route path="admin/field-log" element={<Protected roles={['admin']}><AdminFieldLog /></Protected>} />
        <Route path="survey" element={<Survey />} />
        <Route path="impact" element={<Impact />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
