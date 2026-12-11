import _ from 'lodash';
import { FilterConstant } from './filters.types';
import { SfLocalBranchName } from './local-branches.types';

export enum ZoneName {
  // TO CONVERT TO IDF IN DATABASE AND METABASE IN FUTURE
  AURA = 'LYON',
  // TO _MOVE_ INTO BRETAGNE IN DATABASE AND METABASE IN FUTURE
  BRETAGNE = 'RENNES',
  HZ = 'HORS ZONE',
  IDF = 'PARIS',
  // TO CONVERT TO NORD IN DATABASE AND METABASE IN FUTURE
  LORIENT = 'LORIENT',
  // TO CONVERT TO AURA IN DATABASE AND METABASE IN FUTURE
  NORD = 'LILLE',
  // TO CONVERT INTO BRETAGNE IN DATABASE AND METABASE IN FUTURE
  SUDOUEST = 'SUDOUEST',
}

export enum ZoneSuffix {
  HZ = 'HZ',
  LILLE = 'LILLE',
  LORIENT = 'LORIENT',
  LYON = 'LYON',
  PARIS = 'PARIS',
  RENNES = 'RENNES',
  SUDOUEST = 'SUDOUEST',
}

export enum StaffContactGroup {
  CANDIDATE = 'candidate',
  COACH = 'coach',
  COMPANY = 'company',
  REFERER = 'referer',
}

/**
 * Hard-coded staff contact of `Zones` (`zones.ts`), read from the
 * `STAFF_CONTACT_*` environment variables. Only used as the fallback of a
 * zone referent line not yet saved by an admin; to be removed once every
 * line is confirmed in production.
 */
export type LegacyStaffContact = {
  email: string;
  entourageProEmail: string;
  img: string;
  name: string;
  slackEmail: string;
};

/**
 * Staff contact served for a zone and a group: the admin account chosen as
 * referent in the back office, or the legacy configuration as a fallback.
 */
export type InternalStaffContact = {
  // Referent account; may be missing for a fallback whose account is unknown
  userId?: string;
  name: string;
  // Always a URL: the profile picture, or the default image without one
  img: string;
  hasPicture: boolean;
  // Contact email shown to the members (a generic address in practice)
  email: string;
  // Email of the referent account, used to find them on Slack
  accountEmail: string;
};

export type PublicStaffContact = Omit<InternalStaffContact, 'accountEmail'>;

export type Zone = {
  name: ZoneName;
  sfLocalBranchNames: SfLocalBranchName[];
  staffContact: {
    [
      key in Exclude<StaffContactGroup, StaffContactGroup.REFERER>
    ]: LegacyStaffContact;
  };
  suffix: ZoneSuffix;
};

export const ZoneNameFilters: FilterConstant<ZoneName>[] = [
  { value: ZoneName.IDF, label: _.capitalize(ZoneName.IDF) },
  { value: ZoneName.NORD, label: _.capitalize(ZoneName.NORD) },
  { value: ZoneName.AURA, label: _.capitalize(ZoneName.AURA) },
  { value: ZoneName.LORIENT, label: _.capitalize(ZoneName.LORIENT) },
  { value: ZoneName.BRETAGNE, label: _.capitalize(ZoneName.BRETAGNE) },
  { value: ZoneName.SUDOUEST, label: _.capitalize(ZoneName.SUDOUEST) },
  { value: ZoneName.HZ, label: _.capitalize(ZoneName.HZ) },
];

export type ZoneNameFilter = (typeof ZoneNameFilters)[number];
