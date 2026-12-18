/**
 * Domain events. Publishing an update returns to the organizer immediately; the
 * notifier delivers emails asynchronously (Amazon EventBridge → notifier Lambda).
 */
import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';

export const EVENT_SOURCE = 'huddle.api';

export type DomainEvent =
  | { type: 'event.updated'; eventId: string; version: number }
  | { type: 'invitations.requested'; eventId: string; emails: string[] };

export interface Bus {
  publish(event: DomainEvent): Promise<void>;
}

export class EventBridgeBus implements Bus {
  private readonly client: EventBridgeClient;

  constructor(private readonly busName: string, region: string) {
    this.client = new EventBridgeClient({ region });
  }

  async publish(event: DomainEvent): Promise<void> {
    const out = await this.client.send(
      new PutEventsCommand({
        Entries: [{ EventBusName: this.busName, Source: EVENT_SOURCE, DetailType: event.type, Detail: JSON.stringify(event) }],
      }),
    );
    if (out.FailedEntryCount) {
      throw new Error(`EventBridge rejected ${event.type}: ${out.Entries?.[0]?.ErrorMessage ?? 'unknown error'}`);
    }
  }
}

/** Local development: runs the notifier in the same process, after the response is sent. */
export class InProcessBus implements Bus {
  private handler: ((event: DomainEvent) => Promise<void>) | null = null;

  subscribe(handler: (event: DomainEvent) => Promise<void>): void {
    this.handler = handler;
  }

  async publish(event: DomainEvent): Promise<void> {
    const handler = this.handler;
    if (!handler) return;
    setImmediate(() => {
      handler(event).catch((err) => console.error(`[bus] ${event.type} handler failed`, err));
    });
  }
}
