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

// Runs one job. A provider extending this class handles its job; the runner finds it when the app starts.
export abstract class JobHandler<Job extends JobDefinition = JobDefinition> {
  public abstract readonly job: Job;

  public abstract handle(payload: JobPayload<Job>): Promise<void>;
}

// What a queued job carries besides its name: the Organisation it belongs to (null for a platform job)
// and its payload.
export const jobEnvelope = z.object({
  organisationId: z.uuid().nullable(),
  payload: z.unknown(),
});

export type JobEnvelope = z.output<typeof jobEnvelope>;
