import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { MotionConfig } from 'motion/react';
import { SessionProvider } from './lib/session.tsx';
import { AppShell } from './components/AppShell.tsx';
import { Landing } from './pages/Landing.tsx';
import { Login, Signup } from './pages/Auth.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { Documents } from './pages/Documents.tsx';
import { AddDocument } from './pages/AddDocument.tsx';
import { DocumentDetail } from './pages/DocumentDetail.tsx';

function NotFound() {
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
      <div>
        <h1 style={{ fontSize: 40 }}>Page not found</h1>
        <p style={{ color: 'var(--ink-2)' }}>That link doesn't go anywhere.</p>
        <Link to="/" className="btn btn-primary">
          Go home
        </Link>
      </div>
    </div>
  );
}

export function App() {
  return (
    // "user" = follow the device's Reduce Motion setting for every animation.
    <MotionConfig reducedMotion="user">
      <SessionProvider>
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Dashboard />} />
              <Route path="documents" element={<Documents />} />
              <Route path="documents/:id" element={<DocumentDetail />} />
              <Route path="add" element={<AddDocument />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </SessionProvider>
    </MotionConfig>
  );
}
