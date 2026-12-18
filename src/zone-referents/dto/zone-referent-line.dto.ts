import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';

/** A line of the back office page: one zone and one group. */
export type ZoneReferentLineDto = {
  zone: ZoneName;
  group: StaffContactGroup;
  // `null` for a line never saved
  referent: {
    userId: string;
    firstName: string;
    lastName: string;
    img: string;
    hasPicture: boolean;
  } | null;
  contactEmail: string | null;
  updatedBy: { firstName: string; lastName: string } | null;
  updatedAt: Date | null;
};

/** An admin account that can be chosen as referent. */
export type ZoneReferentAdminDto = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  hasPicture: boolean;
};
