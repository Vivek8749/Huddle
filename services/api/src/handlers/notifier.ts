/** Lambda entry point for Amazon EventBridge rules: sends notices and invitations via Amazon SES. */
import type { EventBridgeEvent } from 'aws-lambda';
import { buildServices } from '../container.js';
import type { DomainEvent } from '../integrations/bus.js';

const services = buildServices();

export async function handler(event: EventBridgeEvent<string, DomainEvent>): Promise<void> {
  // Errors propagate so EventBridge retries; delivery is idempotent per recipient and version.
  await services.notifications.handle(event.detail);
}
