import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Worker } from 'bullmq';

import type { Env } from '../config/env.schema.ts';
import { JobQueue } from './job-queue.ts';
import { JobRunner, type QueuedJob } from './job-runner.ts';
import { BULK_MAIL_QUEUE, JOB_QUEUE, jobBackoffStrategy } from './job.ts';

// Each running job holds a database connection for its unit of work.
const CONCURRENCY = 4;

// Runs queued jobs in this process when JOB_WORKER is auto. A failed attempt is retried with backoff; the
// last one leaves the job in the queue's failed set, logged here as an error. Bulk notification mail runs on
// its own Redis-rate-limited worker so camp mailouts never trigger provider 429s or block auth mail.
@Injectable()
export class JobWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(JobWorker.name);
  private workers: Worker[] = [];
  private running = 0;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly runner: JobRunner,
    private readonly queue: JobQueue,
  ) {}

  public onApplicationBootstrap(): void {
    if (this.config.get('JOB_WORKER', { infer: true }) !== 'auto') {
      return;
    }

    const connection = { url: this.config.get('REDIS_URL', { infer: true }) };
    const { paceMs } = this.config.get('bulkMail', { infer: true });

    const generalWorker = new Worker(JOB_QUEUE, (job) => this.run(job), {
      connection,
      concurrency: CONCURRENCY,
      settings: { backoffStrategy: jobBackoffStrategy },
    });
    // Redis-backed global pacing across all API instances and Organisations: at most 1 bulk notification
    // email per `paceMs`, complementing the per-Organisation staggered delays in JobQueue.
    const bulkMailWorker = new Worker(BULK_MAIL_QUEUE, (job) => this.run(job), {
      connection,
      concurrency: 1,
      limiter: { max: 1, duration: paceMs },
    });
    this.workers = [generalWorker, bulkMailWorker];

    for (const worker of this.workers) {
      worker.on('error', (error) => this.logger.error(`Job worker (${worker.name}): ${error.message}`));
      worker.on('failed', (job, error) => {
        // Ids and the error only; the job's data stays in the queue. A job is finished only when it failed
        // for good, so an attempt that will be retried is a warning.
        const message = `Job ${job?.id ?? '?'} (${job?.name ?? '?'}) failed attempt ${job?.attemptsMade ?? '?'}: ${error.message}`;

        if (job?.finishedOn === undefined) {
          this.logger.warn(message);
        } else {
          this.logger.error(`${message}; it stays failed`);
        }
      });
    }

    // Not awaited: while Redis is unreachable the schedule waits for it, and the app starts meanwhile.
    for (const job of this.runner.recurringJobs()) {
      this.queue.schedule(job).catch((error: unknown) => {
        this.logger.error(
          `Recurring job ${job.name} was not scheduled: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }
  }

  public async onModuleDestroy(): Promise<void> {
    // A graceful close waits for running jobs, and while Redis is unreachable it never returns. With no job
    // running there is nothing to wait for; a job fetched in that moment returns to the queue once its
    // lock expires.
    await Promise.all(this.workers.map((worker) => worker.close(this.running === 0)));
  }

  /**
   * Run one job, counting it as running meanwhile.
   * @param job the queued job
   */
  private async run(job: QueuedJob): Promise<void> {
    this.running += 1;

    try {
      await this.runner.run(job);
    } finally {
      this.running -= 1;
    }
  }
}
