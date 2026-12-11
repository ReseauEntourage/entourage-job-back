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
import { Op } from 'sequelize';
import { REDIS_CLIENT } from 'src/redis/redis.constants';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import { Zones } from 'src/utils/constants/zones';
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
import {
  getFallbackGroup,
  getFallbackStaffContact,
  setStaffContactResolver,
} from './zone-referents.resolver';

const getKey = (zone: ZoneName, group: StaffContactGroup) => `${zone}|${group}`;

/**
 * In-memory copy of the `ZoneReferents` lines, joined to their account, so
 * that the synchronous `User.staffContact` getter can serve them. Loaded at
 * startup in the web and worker processes, reloaded on every message of the
 * `zone-referents:changed` Redis channel and every 5 minutes.
 *
 * A line never saved falls back to the legacy configuration of `Zones`
 * (referer → coach), with the account found by its legacy Entourage Pro email.
 */
@Injectable()
export class ZoneReferentsRegistry implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ZoneReferentsRegistry.name);

  private confirmed = new Map<string, InternalStaffContact>();

  // Legacy Entourage Pro email (lower case) → account id
  private fallbackUserIds = new Map<string, string>();

  // Lines whose fallback was already logged by this process
  private readonly warnedFallbacks = new Set<string>();

  private subscriber: Redis | null = null;

  private reloadInterval: NodeJS.Timeout | null = null;

  // Identifies the messages this process published itself
  private readonly processId = randomUUID();

  constructor(
    @InjectModel(ZoneReferent)
    private readonly zoneReferentModel: typeof ZoneReferent,
    @InjectModel(User)
    private readonly userModel: typeof User,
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

    const confirmed = new Map<string, InternalStaffContact>();
    rows.forEach((row) => {
      if (!row.user) {
        return;
      }
      const hasPicture = !!row.user.userProfile?.hasPicture;
      confirmed.set(getKey(row.zone, row.group), {
        userId: row.user.id,
        name: row.user.firstName,
        img: getReferentImageUrl(row.user.id, hasPicture),
        hasPicture,
        email: row.contactEmail,
        accountEmail: row.user.email,
      });
    });

    this.confirmed = confirmed;
    this.fallbackUserIds = await this.loadFallbackUserIds();
  }

  private async reloadSafely() {
    try {
      await this.reload();
    } catch (error) {
      this.logger.error(`Failed to reload the zone referents: ${error}`);
    }
  }

  private async loadFallbackUserIds() {
    const emails = new Set<string>();
    Object.values(Zones).forEach((zone) => {
      Object.values(zone.staffContact).forEach((contact) => {
        if (contact.entourageProEmail) {
          emails.add(contact.entourageProEmail.toLowerCase());
        }
      });
    });
    if (emails.size === 0) {
      return new Map<string, string>();
    }
    const users = await this.userModel.findAll({
      attributes: ['id', 'email'],
      where: { email: { [Op.in]: [...emails] } },
    });
    return new Map(users.map((user) => [user.email.toLowerCase(), user.id]));
  }

  /** Whether the line was saved by an admin. */
  isConfirmed(zone: ZoneName, group: StaffContactGroup) {
    return this.confirmed.has(getKey(zone, group));
  }

  resolve(
    zone: ZoneName,
    group: StaffContactGroup
  ): InternalStaffContact | undefined {
    const confirmed = this.confirmed.get(getKey(zone, group));
    if (confirmed) {
      return confirmed;
    }
    return this.resolveFallback(zone, group);
  }

  resolveFallback(
    zone: ZoneName,
    group: StaffContactGroup
  ): InternalStaffContact | undefined {
    const legacyEmail =
      Zones[zone]?.staffContact[
        getFallbackGroup(group) as Exclude<
          StaffContactGroup,
          StaffContactGroup.REFERER
        >
      ]?.entourageProEmail;
    const userId = legacyEmail
      ? this.fallbackUserIds.get(legacyEmail.toLowerCase())
      : undefined;

    const key = getKey(zone, group);
    if (!this.warnedFallbacks.has(key)) {
      this.warnedFallbacks.add(key);
      this.logger.warn(
        `Zone referent ${zone} / ${group} not saved yet: serving the legacy configuration`
      );
    }
    return getFallbackStaffContact(zone, group, userId);
  }
}
