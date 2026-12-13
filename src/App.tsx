import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { Header, Label } from './components';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { getRouteMeta } from './routes-meta';
import Home from './Home';
import Announcements from './announcements/AnnouncementsPage';

const LazyCommitteePage = lazy(() => import('./committee/CommitteePage'));
const LazyProjects = lazy(() => import('./projects/ProjectOrbitPage'));
const LazyMembers = lazy(() => import('./members/MemberOrbitPage'));
const LazyLoginPage = lazy(() => import('./auth/LoginPage'));
const LazyAdminDashboard = lazy(() => import('./admin/AdminDashboard'));
const LazyMemberPortalPage = lazy(() => import('./portal/MemberPortalPage'));
const LazyJoinCommunityPage = lazy(() => import('./join/JoinCommunityPage'));

export interface AppRouteComponents {
  CommitteePage?: ComponentType;
  Projects?: ComponentType;
  Members?: ComponentType;
  LoginPage?: ComponentType;
  JoinCommunityPage?: ComponentType;
}

function NotFound() {
  return (
    <main id="main-content" className="coming-soon">
      <div className="section-wrap">
        <Label>404 / Off the drawing board</Label>
        <h1>Let's get you<br /><span className="accent">back on track</span></h1>
        <Link className="outline-link" to="/">Return to CSR-RIT</Link>
      </div>
    </main>
  );
}

function PageSuspenseFallback({ label, message }: { label: string; message: string }) {
  return (
    <main id="main-content" className="coming-soon">
      <div className="section-wrap">
        <Label>{label}</Label>
        <p className="body-copy" role="status">{message}</p>
      </div>
    </main>
  );
}

export default function App({ pages }: { pages?: AppRouteComponents }) {
  const { pathname } = useLocation();
  const CommitteePage = pages?.CommitteePage ?? LazyCommitteePage;
  const Projects = pages?.Projects ?? LazyProjects;
  const Members = pages?.Members ?? LazyMembers;
  const LoginPage = pages?.LoginPage ?? LazyLoginPage;
  const JoinCommunityPage = pages?.JoinCommunityPage ?? LazyJoinCommunityPage;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const meta = getRouteMeta(pathname);
    document.title = meta.title;
  }, [pathname]);

  return (
    <AuthProvider>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Header />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/announcements" element={<Announcements />} />
        <Route
          path="/committee"
          element={
            <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Leadership" message="Loading core committee…" />}>
              <CommitteePage />
            </Suspense>
          }
        />
        <Route
          path="/projects"
          element={
            <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Projects" message="Preparing the project archive…" />}>
              <Projects />
            </Suspense>
          }
        />
        <Route
          path="/members"
          element={
            <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Member portfolio" message="Preparing the member orbit…" />}>
              <Members />
            </Suspense>
          }
        />
        <Route
          path="/join"
          element={
            <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Admissions" message="Loading admissions portal…" />}>
              <JoinCommunityPage />
            </Suspense>
          }
        />
        <Route
          path="/login"
          element={
            <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Member access" message="Loading authentication portal…" />}>
              <LoginPage />
            </Suspense>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute requiredRole="admin">
              <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Administration" message="Loading executive console…" />}>
                <LazyAdminDashboard />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/portal"
          element={
            <ProtectedRoute requiredRole="member">
              <Suspense fallback={<PageSuspenseFallback label="CSR-RIT / Member portal" message="Loading member workspace…" />}>
                <LazyMemberPortalPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
