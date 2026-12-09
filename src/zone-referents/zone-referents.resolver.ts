import { Zones } from 'src/utils/constants/zones';
import {
  InternalStaffContact,
  StaffContactGroup,
  ZoneName,
} from 'src/utils/types/zones.types';

/**
 * Bridge between the `User.staffContact` getter (a Sequelize model, without
 * dependency injection) and the `ZoneReferentsRegistry`. Kept free of any
 * model import to avoid an import cycle with `User`.
 */
type StaffContactResolver = (
  zone: ZoneName,
  group: StaffContactGroup
) => InternalStaffContact | undefined;

let registeredResolver: StaffContactResolver | null = null;

export const setStaffContactResolver = (
  resolver: StaffContactResolver | null
) => {
  registeredResolver = resolver;
};

/**
 * Group of the legacy configuration used as a fallback: the referer group
 * had no referent of its own and used the coach one.
 */
export const getFallbackGroup = (group: StaffContactGroup) =>
  group === StaffContactGroup.REFERER ? StaffContactGroup.COACH : group;

/**
 * Hard-coded staff contact of `Zones`, used until the line is saved by an
 * admin. LORIENT already reads the RENNES variables in `zones.ts`.
 */
export const getFallbackStaffContact = (
  zone: ZoneName,
  group: StaffContactGroup,
  userId?: string
): InternalStaffContact | undefined => {
  const legacy =
    Zones[zone]?.staffContact[
      getFallbackGroup(group) as Exclude<
        StaffContactGroup,
        StaffContactGroup.REFERER
      >
    ];
  if (!legacy) {
    return undefined;
  }
  return {
    userId,
    name: legacy.name,
    img: legacy.img,
    hasPicture: true,
    email: legacy.email,
    accountEmail: legacy.slackEmail,
  };
};

/**
 * Staff contact of a zone and a group: the registry when it is loaded (web
 * and worker processes), the legacy configuration otherwise (scripts).
 */
export const resolveStaffContact = (
  zone: ZoneName,
  group: StaffContactGroup
): InternalStaffContact | undefined => {
  if (registeredResolver) {
    return registeredResolver(zone, group);
  }
  return getFallbackStaffContact(zone, group);
};
