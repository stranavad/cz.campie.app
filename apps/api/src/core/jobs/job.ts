import { z } from 'zod';

// The default queue every general job goes through, and the paced queue for outbound bulk mail so camp
// mailouts never trigger provider rate limits or hold back login links and PDFs.
export const JOB_QUEUE = 'jobs';
export const BULK_MAIL_QUEUE = 'bulk-mail';
export const JOB_QUEUES = [JOB_QUEUE, BULK_MAIL_QUEUE] as const;

export type JobQueueName = (typeof JOB_QUEUES)[number];

// An Organisation job runs in the unit of work of the Organisation that enqueued it; a platform job (such
// as notifying the Platform operator) runs in a platform unit of work, which sees no Organisation's rows.
export type JobScope = 'organisation' | 'platform';

// Webhook delivery retry backoff schedule (~24 hours across 8 attempts: 30s, 2m, 10m, 30m, 1h, 3h, 6h, 12h).
export const WEBHOOK_RETRY_DELAYS_MS = [
  30_000, 120_000, 600_000, 1_800_000, 3_600_000, 10_800_000, 21_600_000, 43_200_000,
] as const;

export const WEBHOOK_BACKOFF_TYPE = 'webhook' as const;

/**
 * Compute the BullMQ custom backoff delay for a Webhook delivery retry attempt.
 * @param attemptsMade number of failed attempts so far (1-based)
 */
export function webhookBackoffDelay(attemptsMade: number): number {
  return WEBHOOK_RETRY_DELAYS_MS[attemptsMade - 1] ?? WEBHOOK_RETRY_DELAYS_MS[WEBHOOK_RETRY_DELAYS_MS.length - 1];
}

/**
 * BullMQ custom backoff strategy registered on the general worker.
 * @param attemptsMade number of failed attempts so far
 * @param type backoff strategy name from job options
 */
export function jobBackoffStrategy(attemptsMade: number, type?: string): number {
  if (type === WEBHOOK_BACKOFF_TYPE) {
    return webhookBackoffDelay(attemptsMade);
  }

  return 30_000 * 2 ** Math.max(0, attemptsMade - 1);
}

// The payload is stored as JSON in Redis, outside the database's encryption and erasure: ids only, never
// personal data.
export interface JobDefinition<Payload extends z.ZodType = z.ZodType> {
  readonly name: string;
  readonly scope: JobScope;
  readonly payload: Payload;
  // Which BullMQ queue the job runs on; defaults to the general queue.
  readonly queue?: JobQueueName;
  // Whether the Platform operator is emailed once the job fails for good, for work nobody else would notice
  // missing, such as a generated PDF.
  readonly alertWhenFailed?: boolean;
  // Override BullMQ's default retry attempts (e.g. 1 for a large non-retriable archive export).
  readonly attempts?: number;
  // Optional named BullMQ backoff strategy (e.g. 'webhook' for ~24h schedule).
  readonly backoffType?: typeof WEBHOOK_BACKOFF_TYPE;
  // When true, the runner invokes the handler without wrapping it in a single long-lived transaction;
  // the handler opens short batched units of work itself for its Organisation.
  readonly manualUnitOfWork?: boolean;
}

// An Organisation job that manages its own short batched units of work (never holds one long DB transaction).
export interface ManualUnitOfWorkJobDefinition<Payload extends z.ZodType = z.ZodType> extends JobDefinition<Payload> {
  readonly scope: 'organisation';
  readonly manualUnitOfWork: true;
}

const noPayload = z.object({});

// A platform job the queue runs on its own every so often, such as removing what expired.
export interface RecurringJobDefinition extends JobDefinition<typeof noPayload> {
  readonly scope: 'platform';
  readonly everyMs: number;
}

export type JobPayload<Job extends JobDefinition> = z.output<Job['payload']>;

/**
 * Tell a recurring job from any other.
 * @param job the definition
 */
export function isRecurring(job: JobDefinition): job is RecurringJobDefinition {
  return 'everyMs' in job;
}

/**
 * Declare a job: its name in the queue, its scope and the schema of its payload.
 * @param job the definition
 */
export function defineJob<Payload extends z.ZodType>(
  job: ManualUnitOfWorkJobDefinition<Payload>,
): ManualUnitOfWorkJobDefinition<Payload>;
export function defineJob<Payload extends z.ZodType>(job: JobDefinition<Payload>): JobDefinition<Payload>;
export function defineJob<Payload extends z.ZodType>(job: JobDefinition<Payload>): JobDefinition<Payload> {
  return job;
}

/**
 * Declare a recurring platform job: its name in the queue and how often it runs.
 * @param job the name and the interval
 */
export function defineRecurringJob(job: { name: string; everyMs: number }): RecurringJobDefinition {
  return { ...job, scope: 'platform', payload: noPayload };
}

// Runs one job inside its runner-managed unit of work. A provider extending this class handles its job.
export abstract class JobHandler<Job extends JobDefinition = JobDefinition> {
  public abstract readonly job: Job;

  public abstract handle(payload: JobPayload<Job>): Promise<void>;
}

// Runs an Organisation job that opens its own short batched units of work instead of one long transaction.
export abstract class ManualUnitOfWorkJobHandler<
  Job extends ManualUnitOfWorkJobDefinition = ManualUnitOfWorkJobDefinition,
> {
  public abstract readonly job: Job;

  public abstract handle(payload: JobPayload<Job>, organisationId: string): Promise<void>;
}

// What a queued job carries besides its name: the Organisation it belongs to (null for a platform job)
// and its payload.
export const jobEnvelope = z.object({
  organisationId: z.uuid().nullable(),
  payload: z.unknown(),
});

export type JobEnvelope = z.output<typeof jobEnvelope>;
