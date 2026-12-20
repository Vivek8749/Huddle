import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { Spinner, ToastProvider } from './components/ui';
import { CrewInbox } from './components/QuestionInbox';
import { SignInPage } from './pages/SignInPage';
import { AckPage } from './pages/guest/AckPage';
import { GuestEventPage } from './pages/guest/GuestEventPage';
import { InvitePage } from './pages/guest/InvitePage';
import { OrgPortalPage } from './pages/guest/OrgPortalPage';
import { NotFound } from './pages/NotFound';
import { HistoryPage } from './pages/organizer/history/HistoryPage';
import { OrganizerLayout } from './pages/organizer/OrganizerLayout';
import { CreateEventPage } from './pages/organizer/CreateEventPage';
import { OrgHome } from './pages/organizer/org/home/OrgHome';
import { PortalEditor } from './pages/organizer/org/portal/PortalEditor';
import { TeamPage } from './pages/organizer/org/team/TeamPage';
import { WelcomeRoute } from './pages/organizer/org/welcome/WelcomeRoute';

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
          {/* Where the Cognito page used to send people back. */}
          <Route path="/auth/callback" element={<Navigate to="/auth/login" replace />} />
          <Route path="/auth/login" element={<SignInPage />} />
          <Route path="/app" element={<OrganizerLayout />}>
            <Route index element={<OrgHome />} />
            <Route path="welcome" element={<WelcomeRoute />} />
            <Route path="new" element={<CreateEventPage />} />
            <Route path="history" element={<HistoryPage />} />
            <Route path="team" element={<TeamPage />} />
            <Route path="portal" element={<PortalEditor />} />
            <Route
              path="events/:id"
              element={
                <Suspense fallback={<Spinner />}>
                  <Studio />
                </Suspense>
              }
            />
            {/* Where these settings used to be. */}
            <Route path="organization" element={<OldOrganizationLink />} />
          </Route>
          <Route path="/e/:slug" element={<GuestEventPage />} />
          <Route path="/e/:slug/invite" element={<InvitePage />} />
          <Route path="/crew/:eventId/:staffId" element={<CrewInbox />} />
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

function OldOrganizationLink() {
  return <Navigate to={`/app/portal${useLocation().hash}`} replace />;
}
