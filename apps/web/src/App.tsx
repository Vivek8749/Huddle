import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { Spinner, ToastProvider } from './components/ui';
import { AuthCallback } from './pages/AuthCallback';
import { SignInPage } from './pages/SignInPage';
import { AckPage } from './pages/guest/AckPage';
import { GuestEventPage } from './pages/guest/GuestEventPage';
import { InvitePage } from './pages/guest/InvitePage';
import { OrgPortalPage } from './pages/guest/OrgPortalPage';
import { NotFound } from './pages/NotFound';
import { Dashboard } from './pages/organizer/Dashboard';
import { OrganizerLayout } from './pages/organizer/OrganizerLayout';
import { OrganizationRoute } from './pages/organizer/org/OrgSettings';

const Landing = lazy(() => import('./pages/Landing').then(({ Landing: Page }) => ({ default: Page })));
const Studio = lazy(() => import('./pages/organizer/studio/Studio').then(({ Studio: Page }) => ({ default: Page })));

export function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <Suspense fallback={null}>
                <Landing />
              </Suspense>
            }
          />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/auth/login" element={<SignInPage />} />
          <Route path="/app" element={<OrganizerLayout />}>
            <Route index element={<Dashboard />} />
            <Route
              path="events/:id"
              element={
                <Suspense fallback={<Spinner />}>
                  <Studio />
                </Suspense>
              }
            />
            <Route path="organization" element={<OrganizationRoute />} />
          </Route>
          <Route path="/e/:slug" element={<GuestEventPage />} />
          <Route path="/e/:slug/invite" element={<InvitePage />} />
          <Route path="/ack/:token" element={<AckPage />} />
          {/* Organization portals, like a company's careers site: /<org> and /<org>/<event>. */}
          <Route path="/:org" element={<OrgPortalPage />} />
          <Route path="/:org/:slug" element={<GuestEventPage />} />
          <Route path="/:org/:slug/invite" element={<InvitePage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
