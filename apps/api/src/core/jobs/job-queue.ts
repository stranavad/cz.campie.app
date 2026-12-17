import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import type { z } from 'zod';

import type { Env } from '../config/env.schema.ts';
import { UnitOfWork } from '../database/unit-of-work.ts';
import {
  BULK_MAIL_QUEUE,
  JOB_QUEUE,
  JOB_QUEUES,
  type JobDefinition,
  type JobEnvelope,
  type JobQueueName,
  type RecurringJobDefinition,
  type WEBHOOK_BACKOFF_TYPE,
} from './job.ts';

const ATTEMPTS = 8;
// Doubles from the first retry: 30 s, 1 min, 2 min, ... about an hour in all, to outlast a provider outage.
const FIRST_RETRY_DELAY_MS = 30_000;
const KEEP_COMPLETED = 1000;
const KEEP_FAILED_SECONDS = 30 * 24 * 60 * 60;
// How long a unit of work waits for its jobs to reach the queue after it commits.
const SEND_WAIT_MS = 2000;

interface GatheredJob {
  readonly queue: JobQueueName;
  readonly name: string;
  readonly data: JobEnvelope;
  readonly delayMs: number | undefined;
  readonly attempts: number | undefined;
  readonly backoffType: typeof WEBHOOK_BACKOFF_TYPE | undefined;
}

@Injectable()
export class JobQueue implements OnModuleDestroy {
  private readonly logger = new Logger(JobQueue.name);
  private readonly queues: Readonly<Record<JobQueueName, Queue>>;
  private readonly bulkMailPaceMs: number;

  constructor(
    config: ConfigService<Env, true>,
    private readonly unitOfWork: UnitOfWork,
  ) {
    const connection = { url: config.get('REDIS_URL', { infer: true }) };
    this.bulkMailPaceMs = config.get('bulkMail', { infer: true }).paceMs;
    const defaultJobOptions = {
      attempts: ATTEMPTS,
      backoff: { type: 'exponential', delay: FIRST_RETRY_DELAY_MS },
      removeOnComplete: { count: KEEP_COMPLETED },
      removeOnFail: { age: KEEP_FAILED_SECONDS },
    };
    const makeQueue = (name: JobQueueName) => {
      const queue = new Queue(name, { connection, defaultJobOptions });
      // Without a listener a connection error would crash the process.
      queue.on('error', (error) => this.logger.error(`Job queue (${name}): ${error.message}`));

      return queue;
    };

    this.queues = {
      [JOB_QUEUE]: makeQueue(JOB_QUEUE),
      [BULK_MAIL_QUEUE]: makeQueue(BULK_MAIL_QUEUE),
    };
  }

  /**
   * Enqueue a job for when the current unit of work commits; an Organisation job takes its Organisation.
   * @param job the job's definition
   * @param payload ids the job works on, never personal data
   * @param options how long after the commit it runs, if not at once
   */
  public enqueue<Payload extends z.ZodType>(
    job: JobDefinition<Payload>,
    payload: z.input<Payload>,
    options: { delayMs?: number } = {},
  ): void {
    // Checked now, so a bad payload fails the change that enqueues it; stored as given, since the runner
    // parses it again.
    job.payload.parse(payload);
    const envelope: JobEnvelope = {
      organisationId: job.scope === 'organisation' ? this.unitOfWork.organisationId : null,
      payload,
    };

    // Sent only after the commit, so a job never runs for a change that rolled back or before the change
    // is visible; all of a unit of work's jobs in one round trip per queue, as a reminder to a whole Turnus makes many.
    this.unitOfWork.gatherAfterCommit(
      this,
      {
        queue: job.queue ?? JOB_QUEUE,
        name: job.name,
        data: envelope,
        delayMs: options.delayMs,
        attempts: job.attempts,
        backoffType: job.backoffType,
      },
      (jobs) => this.send(jobs),
    );
  }

  /**
   * Enqueue an Organisation job once for each of several Organisations, for when the current platform unit
   * of work commits; each runs in its own Organisation's unit of work.
   * @param job the job's definition
   * @param organisationIds the Organisations, never from client input
   * @param payload ids the job works on, never personal data
   * @throws {Error} for a platform job, or from an Organisation's unit of work, which must not reach others
   */
  public enqueueForEach<Payload extends z.ZodType>(
    job: JobDefinition<Payload>,
    organisationIds: readonly string[],
    payload: z.input<Payload>,
  ): void {
    if (job.scope !== 'organisation' || this.unitOfWork.inOrganisation) {
      throw new Error(
        `Job ${job.name} is enqueued for each Organisation only as an Organisation job, from the platform`,
      );
    }

    job.payload.parse(payload);
    const queue = job.queue ?? JOB_QUEUE;

    for (const organisationId of organisationIds) {
      const envelope: JobEnvelope = { organisationId, payload };

      this.unitOfWork.gatherAfterCommit(
        this,
        {
          queue,
          name: job.name,
          data: envelope,
          delayMs: undefined,
          attempts: job.attempts,
          backoffType: job.backoffType,
        },
        (jobs) => this.send(jobs),
      );
    }
  }

  /**
   * Have the queue add a recurring job on its own, every interval, from now on; the same job scheduled by
   * several API instances is one schedule.
   * @param job the recurring job's definition
   */
  public async schedule(job: RecurringJobDefinition): Promise<void> {
    const envelope: JobEnvelope = { organisationId: null, payload: {} };

    await this.queues[JOB_QUEUE].upsertJobScheduler(
      job.name,
      { every: job.everyMs },
      { name: job.name, data: envelope },
    );
  }

  public async onModuleDestroy(): Promise<void> {
    await Promise.all(JOB_QUEUES.map((name) => this.queues[name].close()));
  }

  /**
   * Add a unit of work's jobs to their queues together, waiting for them a short while at most.
   * @param jobs each job's queue, name, Organisation and payload, and how long it waits before it runs
   */
  private async send(jobs: readonly GatheredJob[]): Promise<void> {
    const names = [...new Set(jobs.map(({ name }) => name))].join(', ');
    const byQueue = new Map<JobQueueName, GatheredJob[]>();

    for (const job of jobs) {
      const list = byQueue.get(job.queue);

      if (list === undefined) {
        byQueue.set(job.queue, [job]);
      } else {
        list.push(job);
      }
    }

    // The change is committed by now, so a failure is logged rather than thrown: failing the request
    // would invite repeating a change that happened. While Redis is unreachable an add waits for it
    // without end; the request goes on, and the add with it in the background.
    const added = Promise.all(
      [...byQueue.entries()].map(([queueName, queued]) =>
        this.queues[queueName].addBulk(
          queued.map(({ name, data, delayMs, attempts, backoffType }, index) => {
            // Stagger each Organisation's bulk mail batch so a large send from one Organisation interleaves
            // fairly with other Organisations' reminders instead of monopolising the paced queue.
            const effectiveDelay =
              delayMs ?? (queueName === BULK_MAIL_QUEUE && index > 0 ? index * this.bulkMailPaceMs : undefined);

            return {
              name,
              data,
              opts: {
                ...(effectiveDelay === undefined ? {} : { delay: effectiveDelay }),
                ...(attempts === undefined ? {} : { attempts }),
                ...(backoffType === undefined ? {} : { backoff: { type: backoffType } }),
              },
            };
          }),
        ),
      ),
    ).then(
      () => true,
      (error: unknown) => {
        this.logger.error(`Jobs ${names} were not enqueued: ${error instanceof Error ? error.message : String(error)}`);

        return true;
      },
    );

    if (!(await Promise.race([added, sleep(SEND_WAIT_MS, false, { ref: false })]))) {
      this.logger.error(`Jobs ${names} are not enqueued yet; Redis is unreachable`);
    }
  }
}
