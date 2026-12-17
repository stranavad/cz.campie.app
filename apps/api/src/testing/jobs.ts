import type { INestApplication } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';

import { JobRunner } from '../core/jobs/job-runner.ts';
import {
  BULK_MAIL_QUEUE,
  JOB_QUEUE,
  JOB_QUEUES,
  jobBackoffStrategy,
  type JobEnvelope,
  type JobQueueName,
  type RecurringJobDefinition,
} from '../core/jobs/job.ts';

// Identifies the drain as the holder of the lock on the job it runs.
const TOKEN = 'test-drain';

// One attempt the drain made: completed, retried after delay milliseconds, or failed for good.
export type DrainedAttempt =
  | { readonly job: string; readonly outcome: 'completed' }
  | { readonly job: string; readonly outcome: 'retried'; readonly delay: number; readonly error: string }
  | { readonly job: string; readonly outcome: 'failed'; readonly error: string };

export interface FailedJob {
  readonly job: string;
  readonly attemptsMade: number;
  readonly error: string;
}

async function withQueue<T>(
  redisUrl: string,
  queueName: JobQueueName,
  work: (queue: Queue, worker: Worker) => Promise<T>,
): Promise<T> {
  const connection = { url: redisUrl };
  // A worker without a processor that never runs on its own: the drain fetches every job by hand.
  const queue = new Queue(queueName, { connection });
  const worker = new Worker(queueName, null, {
    connection,
    autorun: false,
    settings: { backoffStrategy: jobBackoffStrategy },
  });

  try {
    return await work(queue, worker);
  } finally {
    await worker.close();
    await queue.close();
  }
}

async function withQueues<T>(
  redisUrl: string,
  work: (handles: readonly { name: JobQueueName; queue: Queue; worker: Worker }[]) => Promise<T>,
): Promise<T> {
  const connection = { url: redisUrl };
  const handles = JOB_QUEUES.map((name) => ({
    name,
    queue: new Queue(name, { connection }),
    worker: new Worker(name, null, {
      connection,
      autorun: false,
      settings: { backoffStrategy: jobBackoffStrategy },
    }),
  }));

  try {
    return await work(handles);
  } finally {
    await Promise.all(
      handles.map(async ({ queue, worker }) => {
        await worker.close();
        await queue.close();
      }),
    );
  }
}

/**
 * The app's job queues, run by hand in a test.
 * @param app the running test app
 * @param redisUrl the test's own Redis database
 */
export function testJobs(app: INestApplication, redisUrl: string) {
  return {
    /**
     * Run queued jobs one at a time through the app's runner until none is left across all queues, including
     * jobs they enqueue; a retry runs at once instead of after its backoff, which the attempt reports. A job
     * enqueued to run later waits, unless asked for.
     * @param options whether to run the jobs enqueued to run later too
     */
    drain: (options: { later?: boolean } = {}) =>
      withQueues(redisUrl, async (handles) => {
        const runner = app.get(JobRunner);
        const attempts: DrainedAttempt[] = [];

        for (;;) {
          let ranAny = false;

          for (const { name, queue, worker } of handles) {
            for (const delayed of await queue.getDelayed()) {
              // Bulk mail jobs carry pacing delays only, never deferred-execution delays.
              if (name === BULK_MAIL_QUEUE || options.later === true || delayed.attemptsMade > 0) {
                await delayed.promote();
              }
            }

            const job = await worker.getNextJob(TOKEN, { block: false });

            if (job === undefined) {
              continue;
            }

            ranAny = true;

            try {
              await runner.run(job);
              await job.moveToCompleted(undefined, TOKEN, false);
              attempts.push({ job: job.name, outcome: 'completed' });
            } catch (thrown) {
              const error = thrown instanceof Error ? thrown : new Error(String(thrown));
              await job.moveToFailed(error, TOKEN, false);

              attempts.push(
                (await job.getState()) === 'failed'
                  ? { job: job.name, outcome: 'failed', error: error.message }
                  : { job: job.name, outcome: 'retried', delay: job.delay, error: error.message },
              );
            }
          }

          if (!ranAny) {
            return attempts;
          }
        }
      }),

    /**
     * Add a recurring job to the queue as its schedule does when it is due; drain() then runs it.
     * @param job the recurring job
     */
    due: (job: RecurringJobDefinition) =>
      withQueue(redisUrl, JOB_QUEUE, async (queue) => {
        const envelope: JobEnvelope = { organisationId: null, payload: {} };

        await queue.add(job.name, envelope);
      }),

    /**
     * Put a job straight into the queue, as one that bypassed the app's enqueue, or that an older version
     * of the app enqueued, would sit there; drain() then runs it.
     * @param name the job's name
     * @param envelope what the job carries, malformed if the test wants it so
     * @param queueName which queue to put it in (defaults to the general queue)
     */
    add: (name: string, envelope: unknown, queueName: JobQueueName = JOB_QUEUE) =>
      withQueue(redisUrl, queueName, async (queue) => {
        await queue.add(name, envelope);
      }),

    /**
     * Inspect currently waiting and delayed jobs in the general queue (for asserting Redis payloads).
     */
    queued: () =>
      withQueue(redisUrl, JOB_QUEUE, async (queue) => {
        const waiting = await queue.getWaiting();
        const delayed = await queue.getDelayed();

        return [...waiting, ...delayed].map((job) => ({ name: job.name, data: job.data as unknown }));
      }),

    /**
     * The jobs the queues hold as failed for good, as anyone inspecting the queues sees them.
     */
    failed: () =>
      withQueues(redisUrl, async (handles): Promise<FailedJob[]> => {
        const all = await Promise.all(handles.map(({ queue }) => queue.getFailed()));

        return all.flat().map((job) => ({ job: job.name, attemptsMade: job.attemptsMade, error: job.failedReason }));
      }),
  };
}
