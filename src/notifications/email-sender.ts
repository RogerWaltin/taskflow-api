import { Injectable } from '@nestjs/common';

/**
 * One outbound email. `idempotencyKey` is the notification's stable
 * logical identity: a real provider integration would pass it
 * through as its own idempotency/dedup key, closing the
 * crash-between-send-and-record window documented in the processor.
 * Recipient addresses and content must never be written to logs.
 */
export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly idempotencyKey: string;
}

export interface EmailDeliveryResult {
  readonly providerMessageId: string;
}

/**
 * Delivery boundary. Task services and queue producers never see
 * this abstraction — only the notification processor does — so a
 * real provider can replace the fake without touching anything
 * upstream.
 */
export abstract class EmailSender {
  abstract send(message: EmailMessage): Promise<EmailDeliveryResult>;
}

/**
 * Predictable fake for tests and local development: sends nothing,
 * records every attempt and every successful "delivery" for
 * inspection, and can be told to fail the next N sends to exercise
 * retry behaviour.
 */
@Injectable()
export class FakeEmailSender extends EmailSender {
  readonly attempts: EmailMessage[] = [];
  readonly sent: EmailMessage[] = [];
  failuresRemaining = 0;

  async send(message: EmailMessage): Promise<EmailDeliveryResult> {
    this.attempts.push(message);
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw new Error('Fake email sender: simulated delivery failure');
    }
    this.sent.push(message);
    return { providerMessageId: `fake-email-${this.sent.length}` };
  }
}
