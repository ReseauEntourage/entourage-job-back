import { getModelToken } from '@nestjs/sequelize';
import { TestingModule } from '@nestjs/testing';
import { User } from 'src/users/models';
import { UserRoles } from 'src/users/users.types';
import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';
import { ZoneReferent } from 'src/zone-referents/models';
import {
  ZONE_REFERENT_GROUPS,
  ZONE_REFERENT_ZONES,
} from 'src/zone-referents/zone-referents.constants';
import { ZoneReferentsRegistry } from 'src/zone-referents/zone-referents.registry';
import { UserFactory } from 'tests/users/user.factory';

export type ZoneReferentsHelperDeps = {
  userFactory: UserFactory;
  zoneReferentModel: typeof ZoneReferent;
  registry: ZoneReferentsRegistry;
};

export const getZoneReferentsHelperDeps = (
  moduleFixture: TestingModule
): ZoneReferentsHelperDeps => ({
  userFactory: moduleFixture.get(UserFactory),
  zoneReferentModel: moduleFixture.get(getModelToken(ZoneReferent)),
  registry: moduleFixture.get(ZoneReferentsRegistry),
});

export const getZoneReferentKey = (zone: ZoneName, group: StaffContactGroup) =>
  `${zone}|${group}`;

/**
 * Creates the 28 lines of the « Référents » page (zone × profile), each with
 * its own admin account, then reloads the registry: the only source of
 * `User.staffContact`, now that the legacy configuration is gone.
 *
 * `accountEmails` sets the email of the referent account of a line, keyed by
 * `getZoneReferentKey(zone, group)`. `onlyLines` saves only these lines and
 * `skippedLines` leaves some unsaved.
 *
 * Call it after `resetTestDB()`, which empties the table.
 */
export const createZoneReferentLines = async (
  { userFactory, zoneReferentModel, registry }: ZoneReferentsHelperDeps,
  {
    accountEmails = {},
    onlyLines,
    skippedLines = [],
  }: {
    accountEmails?: Record<string, string>;
    onlyLines?: string[];
    skippedLines?: string[];
  } = {}
) => {
  const referents: Record<string, User> = {};
  for (const zone of ZONE_REFERENT_ZONES) {
    for (const group of ZONE_REFERENT_GROUPS) {
      const key = getZoneReferentKey(zone, group);
      if (
        skippedLines.includes(key) ||
        (onlyLines && !onlyLines.includes(key))
      ) {
        continue;
      }
      const referent = await userFactory.create(
        {
          role: UserRoles.ADMIN,
          firstName: `${group}${zone}`.replace(/[^a-zA-Z]/g, ''),
          ...(accountEmails[key] ? { email: accountEmails[key] } : {}),
        },
        { userProfile: { hasPicture: false } }
      );
      await zoneReferentModel.create({
        zone,
        group,
        userId: referent.id,
        contactEmail: `contact-${group}-${zone}@entourage-pro.fr`
          .replace(/\s/g, '-')
          .toLowerCase(),
      });
      referents[key] = referent;
    }
  }
  await registry.reload();
  return referents;
};
