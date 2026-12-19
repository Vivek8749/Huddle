/** Public endpoints: the guest link, registration, calendar, spoken update, acknowledgements. */
import type { ClientConfig } from '@huddle/contracts';
import type { Services } from '../container.js';
import type { Router } from '../http/router.js';
import { json } from '../http/types.js';

const open = { auth: false };

export function registerPublicRoutes(router: Router, s: Services): void {
  const { config } = s.deps;

  for (const kind of ['events', 'orgs'] as const) {
    const scope = async (slug: string) => kind === 'events'
      ? `EVENT#${(await s.publicView.requirePublished(slug)).id}`
      : `ORG#${(await s.orgs.requirePublic(slug)).id}`;
    const path = `/api/public/${kind}/:slug/questions`;
    router.add('POST', path, async req =>
      json(201, await s.questions.forward(await scope(req.params.slug!), req.body)), open)
      .add('POST', path + '/status', async req =>
        json(200, await s.questions.status(await scope(req.params.slug!), req.body)), open);
  }

  router
    .add('POST', '/api/public/crew/:id/questions', async req => {
      await s.questions.crew(req.params.id!, req.body);
      return json(200, await s.deps.repo.questions(`EVENT#${req.params.id}`));
    }, open)
    .add('POST', '/api/public/crew/:id/questions/:qid', async req => {
      const member = await s.questions.crew(req.params.id!, req.body);
      return json(200, await s.questions.answer(`EVENT#${req.params.id}`, req.params.qid!, req.body, member.name));
    }, open)
    .add('GET', '/api/health', async () => json(200, { ok: true }), open)
    .add('GET', '/api/config', async () => {
      const body: ClientConfig = {
        publicBaseUrl: config.publicBaseUrl,
        authMode: config.auth.mode,
        cognito: config.auth.mode === 'cognito' ? { domain: config.auth.domain, clientId: config.auth.clientId, region: config.region } : null,
        features: { audio: s.deps.speech.enabled, email: s.deps.mailer.kind, history: config.webDir === null },
        ai: { provider: config.aiProviderLabel },
      };
      return json(200, body, { 'cache-control': 'public, max-age=300' });
    }, open)

    .add('GET', '/api/public/orgs/:org', async (req) => json(200, await s.orgs.publicView(req.params.org!)), open)
    .add('POST', '/api/public/orgs/:org/ask', async (req) => json(200, await s.ask.askOrganization(req.params.org!, req.body)), open)

    .add('GET', '/api/public/events/:slug', async (req) => json(200, await s.publicView.view(req.params.slug!)), open)
    .add('POST', '/api/public/events/:slug/ask', async (req) => json(200, await s.ask.askEvent(req.params.slug!, req.body)), open)
    .add('POST', '/api/public/events/:slug/registrations', async (req) => {
      const registration = await s.guests.register(req.params.slug!, req.body);
      return json(201, { registration: { id: registration.id, name: registration.name, partySize: registration.partySize } });
    }, open)
    .add('GET', '/api/public/events/:slug/calendar.ics', async (req) => ({
      status: 200,
      text: await s.publicView.calendar(req.params.slug!),
      contentType: 'text/calendar; charset=utf-8',
      headers: { 'content-disposition': `attachment; filename="${req.params.slug}.ics"` },
    }), open)
    .add('GET', '/api/public/events/:slug/announcement.mp3', async (req) => ({
      status: 200,
      binary: await s.publicView.announcement(req.params.slug!),
      contentType: 'audio/mpeg',
    }), open)

    .add('GET', '/api/ack/:token', async (req) => json(200, await s.notifications.ackView(req.params.token!)), open)
    .add('POST', '/api/ack/:token', async (req) => json(200, await s.notifications.acknowledge(req.params.token!)), open);
}
