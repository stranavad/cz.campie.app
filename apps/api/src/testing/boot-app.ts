import type { Server } from 'node:http';
import type { INestApplication, LoggerService, Provider, Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';

import { AppModule } from '../app.module.ts';
import { setupApp } from '../app.setup.ts';

// Nothing listens on port 1, so a stray connection is refused at once instead of reaching anything.
const UNREACHABLE = 'http://127.0.0.1:1';

// A complete production configuration with dummy credentials. Booting it reaches no service.
export const PRODUCTION_ENV = {
  APP_ENV: 'production',
  PLATFORM_DOMAIN: 'campie.cz',
  PLATFORM_SCHEME: 'https',
  PRODUCT_NAME: 'Campie',
  PLATFORM_OPERATOR_EMAIL: 'operator@example.com',
  PLATFORM_SUPPORT_EMAIL: 'podpora@example.com',
  PROXY_SECRET: 'test-only-proxy-secret-0123456789abcdef',
  TRUST_PROXY_HOPS: '2',
  DATABASE_ADAPTER: 'neon',
  DATABASE_URL: 'postgres://campie:campie@127.0.0.1:1/campie',
  REDIS_URL: 'redis://127.0.0.1:1',
  JOB_WORKER: 'auto',
  CLOCK_ADAPTER: 'system',
  MAIL_ADAPTER: 'resend',
  RESEND_API_KEY: 're_dummy',
  RESEND_WEBHOOK_SECRET: 'whsec_dGVzdC1vbmx5LXdlYmhvb2stc2lnbmluZy1zZWNyZXQ=',
  MAIL_AUTH_FROM: 'prihlaseni@auth.campie.cz',
  MAIL_NOTIFICATION_FROM: 'info@posta.campie.cz',
  FILE_STORAGE_ADAPTER: 'tigris',
  TIGRIS_STORAGE_ENDPOINT: UNREACHABLE,
  TIGRIS_STORAGE_BUCKET: 'campie',
  TIGRIS_STORAGE_ACCESS_KEY_ID: 'dummy',
  TIGRIS_STORAGE_SECRET_ACCESS_KEY: 'dummy',
  PDF_RENDERER_ADAPTER: 'gotenberg',
  GOTENBERG_URL: UNREACHABLE,
  PAYMENT_GATEWAY_ADAPTER: 'comgate',
  KEY_PROVIDER_ADAPTER: 'secret',
  MASTER_KEY: Buffer.alloc(32, 7).toString('base64'),
  WEBHOOK_SENDER_ADAPTER: 'http',
  LOGIN_MAX_FAILURES_PER_ACCOUNT: '5',
  LOGIN_MAX_FAILURES_PER_IP: '20',
  LOGIN_LOCKOUT_MINUTES: '15',
  REQUEST_LIMIT_WINDOW_MINUTES: '60',
  SIGNUP_LIMIT_PER_IP: '10',
  SIGNUP_LIMIT_PER_EMAIL: '5',
  PASSWORD_RESET_LIMIT_PER_IP: '20',
  PASSWORD_RESET_LIMIT_PER_EMAIL: '3',
  PRICE_PREVIEW_LIMIT_PER_IP: '600',
  PRICE_PREVIEW_LIMIT_PER_ORGANISATION: '20000',
  SUBMISSION_LIMIT_PER_IP: '50',
  SUBMISSION_LIMIT_PER_ORGANISATION: '5000',
  LOGIN_LINK_LIMIT_PER_IP: '30',
  LOGIN_LINK_LIMIT_PER_EMAIL: '5',
  GATEWAY_NOTIFICATION_LIMIT_PER_IP: '20000',
  GATEWAY_NOTIFICATION_LIMIT_PER_ORGANISATION: '2000',
  CARD_PAYMENT_LIMIT_PER_IP: '100',
  CARD_PAYMENT_LIMIT_PER_ORGANISATION: '5000',
  PAYMENT_REMINDER_LIMIT_PER_ORGANISATION: '10',
  GUARDIAN_ACTION_LIMIT_PER_IP: '300',
  GUARDIAN_ACTION_LIMIT_PER_EMAIL: '100',
  PROBLEM_REPORT_LIMIT_PER_IP: '20',
  PROBLEM_REPORT_LIMIT_PER_TARGET: '50',
  TEST_EMAIL_LIMIT_PER_IP: '60',
  TEST_EMAIL_LIMIT_PER_ADMIN: '20',
  BULK_MAIL_HOURLY_LIMIT_PER_ORGANISATION: '1000',
  BULK_MAIL_DAILY_LIMIT_PER_ORGANISATION: '3000',
  BULK_MAIL_PACE_MS: '1000',
  CAMP_LETTERS_DAILY_LIMIT_PER_PARTICIPANT: '1',
  CAMP_LETTER_SHARE_LINK_LIMIT_PER_IP: '60',
  CAMP_LETTER_SHARE_LINK_LIMIT_PER_LINK: '30',
  API_KEY_LIMIT_PER_KEY: '6000',
  API_KEY_LIMIT_PER_ORGANISATION: '20000',
  API_KEY_PRICE_PREVIEW_LIMIT_PER_KEY: '3000',
  API_KEY_SUBMISSION_LIMIT_PER_KEY: '500',
  API_KEY_CARD_PAYMENT_LIMIT_PER_KEY: '500',
} satisfies Record<string, string>;

const initialEnv = new Set(Object.keys(process.env));

export interface BootOptions {
  // Over the test configuration; undefined removes a variable.
  env?: Record<string, string | undefined>;
  // Receives everything the app logs; silent when omitted.
  logger?: LoggerService | false;
  // Test-only controllers mounted next to the app's own, for proving infrastructure without a real route.
  controllers?: Type[];
  // Test-only providers next to the app's own, such as job handlers.
  providers?: Provider[];
}

// Boots the real AppModule as main.ts does.
export async function bootApp({
  env = {},
  logger = false,
  controllers = [],
  providers = [],
}: BootOptions = {}): Promise<INestApplication<Server>> {
  for (const [name, value] of Object.entries(env)) {
    vi.stubEnv(name, value);
  }

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.forRoot()],
    controllers,
    providers,
  }).compile();
  const app = setupApp(moduleRef.createNestApplication<NestExpressApplication<Server>>({ logger, rawBody: true }));
  await app.init();

  return app;
}

// Undoes bootApp's variables, including those the config loader copied into process.env.
export function restoreEnv(): void {
  vi.unstubAllEnvs();

  for (const name of Object.keys(process.env)) {
    if (!initialEnv.has(name)) {
      delete process.env[name];
    }
  }
}
