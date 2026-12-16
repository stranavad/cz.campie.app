import { randomUUID } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

import type { RequestLimitErrorCode } from '@repo/schema/shared';

import type { Env } from '../config/env.schema.ts';
import { UnitOfWork } from '../database/unit-of-work.ts';
import { Clock } from '../ports/clock/clock.port.ts';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// Atomically prunes expired windows, checks both hourly and daily recipient caps for one Organisation,
// and records this bulk send's weighted entry only when both limits have room.
const ADMIT_SCRIPT = `
local hourlyKey = KEYS[1]
local dailyKey = KEYS[2]
local now = tonumber(ARGV[1])
local count = tonumber(ARGV[2])
local hourlyWindow = tonumber(ARGV[3])
local hourlyMax = tonumber(ARGV[4])
local dailyWindow = tonumber(ARGV[5])
local dailyMax = tonumber(ARGV[6])
local member = ARGV[7]

local function sumEntries(key, cutoff)
  redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
  local members = redis.call('ZRANGE', key, 0, -1)
  local total = 0
  for _, item in ipairs(members) do
    local weight = tonumber(string.match(item, ':(%d+)$'))
    if weight then
      total = total + weight
    end
  end
  return total
end

local hourlyTotal = sumEntries(hourlyKey, now - hourlyWindow)
if hourlyTotal + count > hourlyMax then
  return 0
end

local dailyTotal = sumEntries(dailyKey, now - dailyWindow)
if dailyTotal + count > dailyMax then
  return 0
end

redis.call('ZADD', hourlyKey, now, member)
redis.call('PEXPIRE', hourlyKey, hourlyWindow)
redis.call('ZADD', dailyKey, now, member)
redis.call('PEXPIRE', dailyKey, dailyWindow)
return 1
`;

// Enforces per-Organisation hourly and daily bulk notification recipient caps in Redis (by Clock, never IP).
// Shared across payment reminders, open-items reminders and free-form Turnus messages so no Organisation can
// flood Resend or degrade shared sender reputation.
@Injectable()
export class BulkMailThrottle implements OnModuleDestroy {
  private readonly logger = new Logger(BulkMailThrottle.name);
  private readonly redis: Redis;
  private readonly hourlyMax: number;
  private readonly dailyMax: number;

  constructor(
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
    config: ConfigService<Env, true>,
  ) {
    this.redis = new Redis(config.get('REDIS_URL', { infer: true }), { lazyConnect: true, maxRetriesPerRequest: 1 });
    this.redis.on('error', () => undefined);
    const { hourlyLimitPerOrganisation, dailyLimitPerOrganisation } = config.get('bulkMail', { infer: true });
    this.hourlyMax = hourlyLimitPerOrganisation;
    this.dailyMax = dailyLimitPerOrganisation;
  }

  public onModuleDestroy(): void {
    this.redis.disconnect();
  }

  /**
   * Check and reserve outbound bulk mail quota for `recipientCount` emails in the current Organisation's
   * hourly and daily windows before enqueueing jobs. Released automatically if the unit of work rolls back.
   * @param recipientCount how many individual recipient emails are about to be enqueued
   * @throws {HttpException} 429 requests_throttled when either the hourly or daily cap would be exceeded
   */
  public async admit(recipientCount: number): Promise<void> {
    if (recipientCount <= 0) {
      return;
    }

    const organisationId = this.unitOfWork.organisationId;
    const hourlyKey = `bulk-mail:hourly:${organisationId}`;
    const dailyKey = `bulk-mail:daily:${organisationId}`;
    const member = `${randomUUID()}:${recipientCount}`;
    const now = this.clock.now().getTime();

    const admitted = await this.redis.eval(
      ADMIT_SCRIPT,
      2,
      hourlyKey,
      dailyKey,
      String(now),
      String(recipientCount),
      String(HOUR_MS),
      String(this.hourlyMax),
      String(DAY_MS),
      String(this.dailyMax),
      member,
    );

    if (admitted !== 1) {
      const code: RequestLimitErrorCode = 'requests_throttled';

      throw new HttpException(
        { code, message: 'Too many bulk emails for this Organisation, try later' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    this.unitOfWork.afterRollback(async () => {
      try {
        await this.redis.multi().zrem(hourlyKey, member).zrem(dailyKey, member).exec();
      } catch (error) {
        this.logger.warn(
          `Failed to release bulk mail quota after rollback for Organisation ${organisationId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    });
  }
}
