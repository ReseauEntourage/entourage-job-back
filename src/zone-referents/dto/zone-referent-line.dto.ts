import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';

export type ZoneReferentLineStatus = 'confirmed' | 'pending';

/** A line of the back office page: one zone and one group. */
export type ZoneReferentLineDto = {
  zone: ZoneName;
  group: StaffContactGroup;
  status: ZoneReferentLineStatus;
  referent: {
    // Missing for a pending line whose legacy account is unknown
    userId: string | null;
    firstName: string;
    lastName: string | null;
    img: string;
    hasPicture: boolean;
  };
  contactEmail: string;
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
