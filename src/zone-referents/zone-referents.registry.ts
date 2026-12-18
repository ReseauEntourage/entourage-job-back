import { randomUUID } from 'crypto';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import Redis from 'ioredis';
import { REDIS_CLIENT } from 'src/redis/redis.constants';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import {
  InternalStaffContact,
  StaffContactGroup,
  ZoneName,
} from 'src/utils/types/zones.types';
import { ZoneReferent } from './models';
import {
  getReferentImageUrl,
  ZONE_REFERENTS_CHANGED_CHANNEL,
  ZONE_REFERENTS_RELOAD_INTERVAL_MS,
} from './zone-referents.constants';
import { setStaffContactResolver } from './zone-referents.resolver';

const getKey = (zone: ZoneName, group: StaffContactGroup) => `${zone}|${group}`;

/**
 * In-memory copy of the `ZoneReferents` lines, joined to their account, so
 * that the synchronous `User.staffContact` getter can serve them. Loaded at
 * startup in the web and worker processes, reloaded on every message of the
 * `zone-referents:changed` Redis channel and every 5 minutes.
 *
 * A line never saved has no contact: `resolve` returns `undefined`, without
 * substitution, and logs an error once per process and line.
 */
@Injectable()
export class ZoneReferentsRegistry implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ZoneReferentsRegistry.name);

  private lines = new Map<string, InternalStaffContact>();

  // Missing lines already logged by this process
  private readonly reportedMissingLines = new Set<string>();

  private subscriber: Redis | null = null;

  private reloadInterval: NodeJS.Timeout | null = null;

  // Identifies the messages this process published itself
  private readonly processId = randomUUID();

  constructor(
    @InjectModel(ZoneReferent)
    private readonly zoneReferentModel: typeof ZoneReferent,
    @Inject(REDIS_CLIENT)
    private readonly redisClient: Redis
  ) {}

  async onModuleInit() {
    await this.reload();
    setStaffContactResolver((zone, group) => this.resolve(zone, group));

    // A connection in subscriber mode cannot send other commands
    this.subscriber = this.redisClient.duplicate();
    this.subscriber.on('message', (channel: string, sender: string) => {
      // This process already reloaded before publishing
      if (
        channel === ZONE_REFERENTS_CHANGED_CHANNEL &&
        sender !== this.processId
      ) {
        this.reloadSafely();
      }
    });
    // Not awaited: with Redis down at startup, the API and the worker still
    // start, and the periodic reload keeps the registry up to date
    this.subscriber
      .subscribe(ZONE_REFERENTS_CHANGED_CHANNEL)
      .catch((error: unknown) =>
        this.logger.error(
          `Failed to subscribe to ${ZONE_REFERENTS_CHANGED_CHANNEL}: ${error}`
        )
      );

    this.reloadInterval = setInterval(
      () => this.reloadSafely(),
      ZONE_REFERENTS_RELOAD_INTERVAL_MS
    );
    this.reloadInterval.unref?.();
  }

  async onModuleDestroy() {
    setStaffContactResolver(null);
    if (this.reloadInterval) {
      clearInterval(this.reloadInterval);
      this.reloadInterval = null;
    }
    if (this.subscriber) {
      await this.subscriber.quit().catch((): void => undefined);
      this.subscriber = null;
    }
  }

  /**
   * Reloads this process, then asks the other processes to reload. The
   * publication is not awaited: if Redis is down, they catch up on their
   * periodic reload.
   */
  async publishChange() {
    await this.reload();
    this.redisClient
      .publish(ZONE_REFERENTS_CHANGED_CHANNEL, this.processId)
      .catch((error: unknown) =>
        this.logger.error(
          `Failed to publish on ${ZONE_REFERENTS_CHANGED_CHANNEL}: ${error}`
        )
      );
  }

  async reload() {
    const rows = await this.zoneReferentModel.findAll({
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'firstName', 'email'],
          include: [
            {
              model: UserProfile,
              as: 'userProfile',
              attributes: ['hasPicture'],
            },
          ],
        },
      ],
    });

    const lines = new Map<string, InternalStaffContact>();
    rows.forEach((row) => {
      if (!row.user) {
        return;
      }
      const hasPicture = !!row.user.userProfile?.hasPicture;
      lines.set(getKey(row.zone, row.group), {
        userId: row.user.id,
        name: row.user.firstName,
        img: getReferentImageUrl(row.user.id, hasPicture),
        hasPicture,
        email: row.contactEmail,
        accountEmail: row.user.email,
      });
    });

    this.lines = lines;
  }

  private async reloadSafely() {
    try {
      await this.reload();
    } catch (error) {
      this.logger.error(`Failed to reload the zone referents: ${error}`);
    }
  }

  /** Whether the line was saved by an admin. */
  isConfirmed(zone: ZoneName, group: StaffContactGroup) {
    return this.lines.has(getKey(zone, group));
  }

  /**
   * The saved line, or `undefined` (no substitution) with an error logged once
   * per process and line, so that Datadog can alert the technical team.
   */
  resolve(
    zone: ZoneName,
    group: StaffContactGroup
  ): InternalStaffContact | undefined {
    const key = getKey(zone, group);
    const line = this.lines.get(key);
    if (!line && !this.reportedMissingLines.has(key)) {
      this.reportedMissingLines.add(key);
      this.logger.error(`Zone referent ${zone} / ${group} missing`);
    }
    return line;
  }
}
