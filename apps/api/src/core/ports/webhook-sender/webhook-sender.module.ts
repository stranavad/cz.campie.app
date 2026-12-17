import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../config/env.schema.ts';
import { Clock } from '../clock/clock.port.ts';
import { FakeWebhookSender } from './fake-webhook-sender.adapter.ts';
import { HttpWebhookSender } from './http-webhook-sender.adapter.ts';
import { WebhookSender } from './webhook-sender.port.ts';

@Global()
@Module({
  providers: [
    {
      provide: WebhookSender,
      inject: [ConfigService, Clock],
      useFactory: (config: ConfigService<Env, true>, clock: Clock): WebhookSender => {
        const webhookSender = config.get('webhookSender', { infer: true });

        return webhookSender.adapter === 'http' ? new HttpWebhookSender() : new FakeWebhookSender(clock);
      },
    },
  ],
  exports: [WebhookSender],
})
export class WebhookSenderModule {}
