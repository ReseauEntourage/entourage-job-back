import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op, UniqueConstraintError } from 'sequelize';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import { UserRoles } from 'src/users/users.types';
import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';
import {
  UpdateZoneReferentDto,
  ZoneReferentAdminDto,
  ZoneReferentLineDto,
} from './dto';
import { ZoneReferent } from './models';
import {
  formatZoneReferentAssignment,
  getReferentImageUrl,
  ZONE_REFERENT_GROUPS,
  ZONE_REFERENT_ZONES,
} from './zone-referents.constants';
import { ZoneReferentsRegistry } from './zone-referents.registry';

export const ZoneReferentErrorCodes = {
  REFERENT_ACCOUNT: 'REFERENT_ACCOUNT',
  // 400: the line, the referent or the contact email of a save
  UNKNOWN_LINE: 'UNKNOWN_LINE',
  INVALID_REFERENT: 'INVALID_REFERENT',
  INVALID_CONTACT_EMAIL: 'INVALID_CONTACT_EMAIL',
  // A field the body does not accept (e.g. an extra property)
  INVALID_BODY: 'INVALID_BODY',
} as const;

const ADMIN_SEARCH_LIMIT = 20;

@Injectable()
export class ZoneReferentsService {
  private readonly logger = new Logger(ZoneReferentsService.name);

  constructor(
    @InjectModel(ZoneReferent)
    private readonly zoneReferentModel: typeof ZoneReferent,
    @InjectModel(User)
    private readonly userModel: typeof User,
    private readonly registry: ZoneReferentsRegistry
  ) {}

  /** The 28 lines of the back office page, saved or pending. */
  async findAll(): Promise<ZoneReferentLineDto[]> {
    const rows = await this.zoneReferentModel.findAll({
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'firstName', 'lastName'],
          include: [
            {
              model: UserProfile,
              as: 'userProfile',
              attributes: ['hasPicture'],
            },
          ],
        },
        {
          model: User,
          as: 'updatedBy',
          attributes: ['firstName', 'lastName'],
          paranoid: false,
        },
      ],
    });
    const rowsByKey = new Map(
      rows.map((row) => [`${row.zone}|${row.group}`, row])
    );

    return ZONE_REFERENT_ZONES.flatMap((zone) =>
      ZONE_REFERENT_GROUPS.map((group): ZoneReferentLineDto => {
        const row = rowsByKey.get(`${zone}|${group}`);
        if (row?.user) {
          const hasPicture = !!row.user.userProfile?.hasPicture;
          return {
            zone,
            group,
            status: 'confirmed',
            referent: {
              userId: row.user.id,
              firstName: row.user.firstName,
              lastName: row.user.lastName,
              img: getReferentImageUrl(row.user.id, hasPicture),
              hasPicture,
            },
            contactEmail: row.contactEmail,
            updatedBy: row.updatedBy
              ? {
                  firstName: row.updatedBy.firstName,
                  lastName: row.updatedBy.lastName,
                }
              : null,
            updatedAt: row.updatedAt,
          };
        }
        const fallback = this.registry.resolveFallback(zone, group);
        return {
          zone,
          group,
          status: 'pending',
          referent: {
            userId: fallback?.userId ?? null,
            firstName: fallback?.name ?? '',
            lastName: null,
            img: fallback?.img ?? '',
            hasPicture: !!fallback?.hasPicture,
          },
          contactEmail: fallback?.email ?? '',
          updatedBy: null,
          updatedAt: null,
        };
      })
    );
  }

  /** Saves the referent and the contact email of a line (upsert). */
  async update(
    zone: string,
    group: string,
    dto: UpdateZoneReferentDto,
    updatedById: string
  ) {
    if (!ZONE_REFERENT_ZONES.includes(zone as ZoneName)) {
      throw new BadRequestException({
        error: ZoneReferentErrorCodes.UNKNOWN_LINE,
        message: `Unknown zone ${zone}`,
      });
    }
    if (!ZONE_REFERENT_GROUPS.includes(group as StaffContactGroup)) {
      throw new BadRequestException({
        error: ZoneReferentErrorCodes.UNKNOWN_LINE,
        message: `Unknown group ${group}`,
      });
    }
    const referent = await this.userModel.findByPk(dto.userId, {
      attributes: ['id', 'role'],
    });
    if (!referent || referent.role !== UserRoles.ADMIN) {
      throw new BadRequestException({
        error: ZoneReferentErrorCodes.INVALID_REFERENT,
        message: 'The referent must be an active admin account',
      });
    }

    const previous = await this.zoneReferentModel.findOne({
      where: { zone, group },
    });
    const contactEmail = dto.contactEmail.trim().toLowerCase();
    if (previous) {
      await previous.update({
        userId: referent.id,
        contactEmail,
        updatedById,
      });
    } else {
      try {
        await this.zoneReferentModel.create({
          zone,
          group,
          userId: referent.id,
          contactEmail,
          updatedById,
        });
      } catch (error) {
        // Another admin created the same line meanwhile: the last save wins
        if (!(error instanceof UniqueConstraintError)) {
          throw error;
        }
        await this.zoneReferentModel.update(
          { userId: referent.id, contactEmail, updatedById },
          { where: { zone, group } }
        );
      }
    }

    this.logger.log(
      `Zone referent ${zone} / ${group} saved by ${updatedById}: ` +
        `user ${previous?.userId ?? '(fallback)'} → ${referent.id}, ` +
        `contact ${previous?.contactEmail ?? '(fallback)'} → ${contactEmail}`
    );

    await this.registry.publishChange();

    const lines = await this.findAll();
    return lines.find((line) => line.zone === zone && line.group === group);
  }

  /** Active admin accounts matching a name or an email, 20 at most. */
  async searchAdmins(search?: string): Promise<ZoneReferentAdminDto[]> {
    const term = search?.trim();
    const users = await this.userModel.findAll({
      attributes: ['id', 'firstName', 'lastName', 'email'],
      where: {
        role: UserRoles.ADMIN,
        ...(term
          ? {
              [Op.or]: [
                { firstName: { [Op.iLike]: `%${term}%` } },
                { lastName: { [Op.iLike]: `%${term}%` } },
                { email: { [Op.iLike]: `%${term}%` } },
              ],
            }
          : {}),
      },
      include: [
        {
          model: UserProfile,
          as: 'userProfile',
          attributes: ['hasPicture'],
        },
      ],
      order: [
        ['firstName', 'ASC'],
        ['lastName', 'ASC'],
      ],
      limit: ADMIN_SEARCH_LIMIT,
    });
    return users.map((user) => ({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      hasPicture: !!user.userProfile?.hasPicture,
    }));
  }

  /** Saved lines whose referent is this account, as « Zone — profil ». */
  async getAssignmentsForUser(userId: string): Promise<string[]> {
    const rows = await this.zoneReferentModel.findAll({
      attributes: ['zone', 'group'],
      where: { userId },
    });
    const order = (row: ZoneReferent) =>
      ZONE_REFERENT_ZONES.indexOf(row.zone) * 10 +
      ZONE_REFERENT_GROUPS.indexOf(row.group);
    return rows
      .sort((a, b) => order(a) - order(b))
      .map((row) => formatZoneReferentAssignment(row.zone, row.group));
  }

  /**
   * Refuses (409) an action that would remove a referent account (deletion,
   * loss of the Admin role), listing the lines to reassign first.
   */
  async assertIsNotReferent(userId: string, action: string) {
    const assignments = await this.getAssignmentsForUser(userId);
    if (assignments.length > 0) {
      this.logger.warn(
        `Refused ${action} of user ${userId}: referent of ${assignments.join(', ')}`
      );
      throw new ConflictException({
        statusCode: 409,
        error: ZoneReferentErrorCodes.REFERENT_ACCOUNT,
        message: `This account is the referent of ${assignments.join(', ')}`,
        assignments,
      });
    }
  }

  /** Ids of the accounts referent of at least one saved line. */
  async getReferentUserIds(): Promise<string[]> {
    const rows = await this.zoneReferentModel.findAll({
      attributes: ['userId'],
    });
    return [...new Set(rows.map((row) => row.userId))];
  }

  /**
   * After a change of the name or picture of an account: reloads the
   * registries when it is a referent, so the contact follows the account.
   */
  async notifyAccountChanged(userId: string) {
    const count = await this.zoneReferentModel.count({ where: { userId } });
    if (count > 0) {
      await this.registry.publishChange();
    }
  }
}
