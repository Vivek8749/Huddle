import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';

export interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendResult {
  status: 'sent' | 'logged' | 'failed';
  error?: string;
}

export interface Mailer {
  readonly kind: 'ses' | 'outbox';
  send(mail: Mail): Promise<SendResult>;
}

/** Amazon SES. In the SES sandbox, recipients must be verified identities. */
export class SesMailer implements Mailer {
  readonly kind = 'ses';
  private readonly ses: SESv2Client;

  constructor(private readonly from: string, region: string) {
    this.ses = new SESv2Client({ region });
  }

  async send(mail: Mail): Promise<SendResult> {
    try {
      await this.ses.send(
        new SendEmailCommand({
          FromEmailAddress: this.from,
          Destination: { ToAddresses: [mail.to] },
          Content: {
            Simple: {
              Subject: { Data: mail.subject, Charset: 'UTF-8' },
              Body: { Html: { Data: mail.html, Charset: 'UTF-8' }, Text: { Data: mail.text, Charset: 'UTF-8' } },
            },
          },
        }),
      );
      return { status: 'sent' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`SES send to ${mail.to} failed: ${message}`);
      return { status: 'failed', error: message.slice(0, 300) };
    }
  }
}

/** Local development: writes each email to .data/outbox/ so you can open it in a browser. */
export class OutboxMailer implements Mailer {
  readonly kind = 'outbox';

  constructor(private readonly dir: string) {}

  async send(mail: Mail): Promise<SendResult> {
    await mkdir(this.dir, { recursive: true });
    const file = join(this.dir, `${Date.now()}-${mail.to.replace(/[^a-z0-9]+/gi, '_')}.html`);
    const header = `<!-- To: ${mail.to}\n     Subject: ${mail.subject} -->\n`;
    await writeFile(file, header + mail.html);
    console.log(`[outbox] ${mail.to} · ${mail.subject} → ${file}`);
    return { status: 'logged' };
  }
}
