import { ForwardInput, type GuestQuestion, ReceiptInput, ReplyInput } from '@huddle/contracts';
import { z } from 'zod';
import { StaleWriteError } from '../data/repository.js';
import { newId, newToken } from '../domain/ids.js';
import { conflict, notFound, parseBody, tooMany } from '../http/errors.js';
import type { Deps } from './deps.js';

const CrewInput = z.object({ staffId: z.uuid(), token: z.string().length(24) });

export class QuestionsService {
  constructor(private readonly d: Deps) {}

  async forward(scope: string, body: unknown) {
    const { question } = parseBody(ForwardInput, body);
    const now = this.d.now();
    if (await this.d.repo.countUse(`forward#${scope}`, now) > this.d.config.limits.guestQuestionsPerDay)
      throw tooMany('The team has received a lot of questions today. Please try again tomorrow.');
    const id = newId();
    const token = newToken();
    await this.d.repo.addQuestion(scope, {
      id, question, createdAt: now.toISOString(), answer: null, answeredBy: null, answeredAt: null,
    }, token);
    return { id, token };
  }

  async status(scope: string, body: unknown): Promise<GuestQuestion> {
    const input = parseBody(ReceiptInput, body);
    const row = await this.d.repo.question(scope, input.id);
    if (!row || row.token !== input.token) throw notFound('Question');
    const { token, state, ...question } = row;
    return question;
  }

  async answer(scope: string, id: string, body: unknown, answeredBy: string) {
    const { answer } = parseBody(ReplyInput, body);
    const row = await this.d.repo.question(scope, id);
    if (!row) throw notFound('Question');
    try {
      await this.d.repo.answerQuestion(scope, { ...row, answer, answeredBy, answeredAt: this.d.now().toISOString() });
    } catch (err) {
      if (err instanceof StaleWriteError) throw conflict('Someone already answered this question.');
      throw err;
    }
    return { ok: true };
  }

  async issueAccess(eventId: string, staffId: string) {
    if (!(await this.d.repo.listStaff(eventId)).some(m => m.id === staffId)) throw notFound('Crew member');
    const token = newToken();
    await this.d.repo.setCrewAccess(eventId, staffId, token);
    return { token };
  }

  async crew(eventId: string, body: unknown) {
    const { staffId, token } = parseBody(CrewInput, body);
    if (await this.d.repo.crewAccess(eventId, staffId) !== token) throw notFound('Inbox');
    const member = (await this.d.repo.listStaff(eventId)).find(m => m.id === staffId);
    if (!member) throw notFound('Inbox');
    return member;
  }
}
