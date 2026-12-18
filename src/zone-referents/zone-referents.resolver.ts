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
 * Staff contact of a zone and a group: the registry's line, or `undefined`
 * when the line is missing or the registry is not loaded (scripts).
 */
export const resolveStaffContact = (
  zone: ZoneName,
  group: StaffContactGroup
): InternalStaffContact | undefined => registeredResolver?.(zone, group);
