/** Builds the service graph from configuration: AWS clients in the cloud, local stand-ins on a laptop. */
import { type Config, loadConfig } from './config.js';
import { DynamoTable } from './data/dynamo-table.js';
import { FileTable } from './data/file-table.js';
import { Repository, withPersonIndex } from './data/repository.js';
import { type AiClient, HttpAiClient, LambdaAiClient } from './integrations/ai-client.js';
import { type Bus, EventBridgeBus, InProcessBus } from './integrations/bus.js';
import { dailySpend, type PaidService } from './integrations/daily-cap.js';
import { type Mailer, OutboxMailer, SesMailer } from './integrations/mailer.js';
import { type Moderator, NoModerator, RekognitionModerator } from './integrations/moderation.js';
import { NoSpeech, PollySpeech, type Speech } from './integrations/speech.js';
import { LocalStorage, type MediaStorage, S3Storage } from './integrations/storage.js';
import { QuestionsService } from './services/questions.service.js';
import { AskService } from './services/ask.service.js';
import { AssistantService } from './services/assistant.service.js';
import type { Deps } from './services/deps.js';
import { EventsService } from './services/events.service.js';
import { GuestsService } from './services/guests.service.js';
import { HistoryService } from './services/history.service.js';
import { InvitationsService } from './services/invitations.service.js';
import { MediaService } from './services/media.service.js';
import { NotificationsService } from './services/notifications.service.js';
import { OrganizationsService } from './services/organizations.service.js';
import { PublicService } from './services/public.service.js';
import { PublishingService } from './services/publishing.service.js';
import { SiteService } from './services/site.service.js';

export interface Services {
  deps: Deps;
  orgs: OrganizationsService;
  events: EventsService;
  assistant: AssistantService;
  publishing: PublishingService;
  invitations: InvitationsService;
  guests: GuestsService;
  history: HistoryService;
  notifications: NotificationsService;
  publicView: PublicService;
  ask: AskService;
  questions: QuestionsService;
  media: MediaService;
  site: SiteService;
}

export function buildServices(config: Config = loadConfig(), overrides: Partial<Deps> = {}): Services {
  const table = config.table.kind === 'dynamodb' ? new DynamoTable(config.table.name, config.region) : new FileTable(config.table.path, withPersonIndex);
  const repo = overrides.repo ?? new Repository(table);
  const now = overrides.now ?? (() => new Date());
  const spend = (service: PaidService) => dailySpend(service, config.dailyCaps, repo, now);
  const ai: AiClient = config.ai.kind === 'lambda' ? new LambdaAiClient(config.ai.functionName, config.region, spend('ai')) : new HttpAiClient(config.ai.url);
  const mailer: Mailer = config.mail.kind === 'ses' ? new SesMailer(config.mail.from, config.region) : new OutboxMailer(config.mail.dir);
  const bus: Bus = config.bus.kind === 'eventbridge' ? new EventBridgeBus(config.bus.busName, config.region) : new InProcessBus();
  const speech: Speech = config.speech.kind === 'polly' ? new PollySpeech(config.speech.voiceId, config.region, spend('speech')) : new NoSpeech();

  const storage: MediaStorage = config.media.kind === 's3' ? new S3Storage(config.media.bucket, config.region) : new LocalStorage(config.media.dir);
  const moderator: Moderator = config.moderation === 'rekognition' ? new RekognitionModerator(config.region, spend('moderation')) : new NoModerator();

  const deps: Deps = { config, repo, ai, mailer, bus, speech, storage, moderator, now, ...overrides };
  const orgs = new OrganizationsService(deps);
  const events = new EventsService(deps);
  const guests = new GuestsService(deps);
  const publicView = new PublicService(deps, guests);
  const notifications = new NotificationsService(deps);
  if (deps.bus instanceof InProcessBus) deps.bus.subscribe((e) => notifications.handle(e));

  return {
    deps,
    orgs,
    events,
    assistant: new AssistantService(deps, events, orgs),
    publishing: new PublishingService(deps, events),
    invitations: new InvitationsService(deps, events),
    guests,
    history: new HistoryService(deps),
    notifications,
    publicView,
    questions: new QuestionsService(deps),
    ask: new AskService(deps, publicView, orgs, guests),
    media: new MediaService(deps, events),
    site: new SiteService(deps, events),
  };
}
