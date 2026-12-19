/** Organizer endpoints. In AWS these sit behind the Cognito JWT authorizer. */
import { CreateEventInput, InvitationInput, PublishInput, SendInvitationsInput, SendMessageInput } from '@huddle/contracts';
import type { Services } from '../container.js';
import { parseBody } from '../http/errors.js';
import type { Router } from '../http/router.js';
import { type ApiRequest, json } from '../http/types.js';

const auth = { auth: true };

export function registerOrganizerRoutes(router: Router, s: Services): void {
  const owned = (req: ApiRequest) => s.events.requireOwned(req.params.id!, req.user!);

  router
    // the signed-in person, as a guest or on the crew
    .add('GET', '/api/me/events', async (req) => json(200, { events: await s.history.list(req.user!) }), auth)

    // organization (portal profile, members)
    .add('GET', '/api/org', async (req) => json(200, await s.orgs.view(req.user!)), auth)
    .add('POST', '/api/org', async (req) => json(201, await s.orgs.create(req.user!, req.body)), auth)
    .add('PUT', '/api/org', async (req) => json(200, await s.orgs.update(req.user!, req.body)), auth)
    .add('POST', '/api/org/events', async (req) => json(200, { events: await s.events.addToOrganization(req.user!, req.body) }), auth)
    .add('GET', '/api/org/invites/:code', async (req) => json(200, await s.orgs.invite(req.params.code!)), auth)
    .add('POST', '/api/org/code', async (req) => json(200, await s.orgs.newCode(req.user!)), auth)
    .add('PUT', '/api/org/members/:userId', async (req) => json(200, await s.orgs.setRole(req.user!, req.params.userId!, req.body)), auth)
    .add('DELETE', '/api/org/members/:userId', async (req) => json(200, await s.orgs.removeMember(req.user!, req.params.userId!)), auth)
    .add('POST', '/api/org/join', async (req) => json(200, await s.orgs.join(req.user!, req.body)), auth)

    .add('GET', '/api/events', async (req) => json(200, { events: await s.events.list(req.user!) }), auth)
    .add('POST', '/api/events', async (req) => {
      if (req.body && typeof req.body === 'object' && 'title' in req.body) {
        return json(201, { view: await s.events.createNamed(req.user!, req.body) });
      }
      const { text } = parseBody(SendMessageInput, req.body);
      return json(201, await s.assistant.createFromMessage(req.user!, text));
    }, auth)
    .add('GET', '/api/events/:id', async (req) => json(200, await s.events.view(await owned(req))), auth)
    .add('DELETE', '/api/events/:id', async (req) => {
      const record = await owned(req);
      await s.media.removeAll(record);
      await s.events.remove(record);
      return json(200, { deleted: true });
    }, auth)

    .add('GET', '/api/events/:id/history', async (req) =>
      json(200, await s.deps.repo.draftHistory((await owned(req)).id)), auth)

    .add('GET', '/api/events/:id/questions', async req =>
      json(200, await s.deps.repo.questions(`EVENT#${(await owned(req)).id}`)), auth)
    .add('POST', '/api/events/:id/questions/:qid', async req =>
      json(200, await s.questions.answer(`EVENT#${(await owned(req)).id}`, req.params.qid!, req.body, 'Organizer')), auth)
    .add('POST', '/api/events/:id/staff/:staffId/inbox', async req =>
      json(201, await s.questions.issueAccess((await owned(req)).id, req.params.staffId!)), auth)
    .add('GET', '/api/org/questions', async req =>
      json(200, await s.deps.repo.questions(`ORG#${(await s.orgs.requireMembership(req.user!)).org.id}`)), auth)
    .add('POST', '/api/org/questions/:qid', async req =>
      json(200, await s.questions.answer(`ORG#${(await s.orgs.requireMembership(req.user!)).org.id}`,
        req.params.qid!, req.body, 'Organizer')), auth)

    // assistant chat
    .add('GET', '/api/events/:id/messages', async (req) => json(200, { messages: await s.assistant.history(await owned(req)) }), auth)
    .add('POST', '/api/events/:id/messages', async (req) => {
      const { text } = parseBody(SendMessageInput, req.body);
      return json(200, await s.assistant.sendMessage(await owned(req), text, req.user!.id));
    }, auth)

    // draft editing and publishing
    .add('PUT', '/api/events/:id/draft', async (req) => json(200, await s.events.replaceDraft(await owned(req), req.body, req.user!.id)), auth)
    .add('POST', '/api/events/:id/draft/discard', async (req) => json(200, await s.events.discardDraft(await owned(req), req.user!.id)), auth)
    .add('POST', '/api/events/:id/publish/preview', async (req) => json(200, await s.publishing.preview(await owned(req))), auth)
    .add('POST', '/api/events/:id/publish', async (req) => {
      const input = parseBody(PublishInput, req.body);
      return json(200, await s.publishing.publish(await owned(req), input));
    }, auth)
    .add('GET', '/api/events/:id/updates', async (req) => json(200, { updates: await s.notifications.updates(await owned(req)) }), auth)

    // e-invitations
    .add('POST', '/api/events/:id/invitation/generate', async (req) => {
      const options = parseBody(InvitationInput, req.body ?? {});
      return json(200, await s.invitations.generate(await owned(req), options));
    }, auth)
    .add('PUT', '/api/events/:id/invitation', async (req) => json(200, await s.invitations.update(await owned(req), req.body)), auth)
    .add('POST', '/api/events/:id/invitations/send', async (req) => {
      const { emails } = parseBody(SendInvitationsInput, req.body);
      return json(202, await s.invitations.send(await owned(req), emails));
    }, auth)

    // page design: theme, photos and videos
    .add('PUT', '/api/events/:id/site', async (req) => json(200, await s.site.save(await owned(req), req.body)), auth)
    .add('POST', '/api/events/:id/site/design', async (req) => json(200, await s.site.autoDesign(await owned(req), req.body)), auth)
    .add('POST', '/api/events/:id/media/uploads', async (req) => json(201, await s.media.createUpload(await owned(req), req.body)), auth)
    .add('POST', '/api/events/:id/media', async (req) => json(201, await s.media.register(await owned(req), req.body)), auth)
    .add('PUT', '/api/events/:id/media/:mediaId', async (req) => json(200, await s.media.updateAltText(await owned(req), req.params.mediaId!, req.body)), auth)
    .add('DELETE', '/api/events/:id/media/:mediaId', async (req) => json(200, await s.media.remove(await owned(req), req.params.mediaId!)), auth)

    // guests and staff
    .add('GET', '/api/events/:id/registrations', async (req) => json(200, { registrations: await s.guests.listRegistrations(await owned(req)) }), auth)
    .add('GET', '/api/events/:id/staff', async (req) => json(200, { staff: await s.guests.listStaff(await owned(req)) }), auth)
    .add('POST', '/api/events/:id/staff', async (req) => json(201, { member: await s.guests.addStaff(await owned(req), req.body) }), auth)
    .add('DELETE', '/api/events/:id/staff/:staffId', async (req) => {
      await s.guests.removeStaff(await owned(req), req.params.staffId!);
      return json(200, { deleted: true });
    }, auth);
}
