import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';

// Redis channel published after every change of a zone referent line, or of
// the name or picture of a referent account: each process reloads its registry
export const ZONE_REFERENTS_CHANGED_CHANNEL = 'zone-referents:changed';

// Safety reload, in case a Redis message is lost
export const ZONE_REFERENTS_RELOAD_INTERVAL_MS = 5 * 60 * 1000;

// Zones in the order of the back office page
export const ZONE_REFERENT_ZONES: ZoneName[] = [
  ZoneName.IDF,
  ZoneName.AURA,
  ZoneName.NORD,
  ZoneName.BRETAGNE,
  ZoneName.LORIENT,
  ZoneName.SUDOUEST,
  ZoneName.HZ,
];

export const ZONE_REFERENT_GROUPS: StaffContactGroup[] = [
  StaffContactGroup.CANDIDATE,
  StaffContactGroup.COACH,
  StaffContactGroup.REFERER,
  StaffContactGroup.COMPANY,
];

export const ZONE_REFERENT_GROUP_LABELS: Record<StaffContactGroup, string> = {
  [StaffContactGroup.CANDIDATE]: 'candidat',
  [StaffContactGroup.COACH]: 'coach',
  [StaffContactGroup.REFERER]: 'prescripteur',
  [StaffContactGroup.COMPANY]: 'entreprise',
};

const ZONE_REFERENT_LABELS: Record<ZoneName, string> = {
  [ZoneName.IDF]: 'Paris',
  [ZoneName.AURA]: 'Lyon',
  [ZoneName.NORD]: 'Lille',
  [ZoneName.BRETAGNE]: 'Rennes',
  [ZoneName.LORIENT]: 'Lorient',
  [ZoneName.SUDOUEST]: 'Sud-Ouest',
  [ZoneName.HZ]: 'National',
};

export const getZoneReferentLabel = (zone: ZoneName) =>
  ZONE_REFERENT_LABELS[zone];

// « Lyon — coach », as listed in the refusal messages
export const formatZoneReferentAssignment = (
  zone: ZoneName,
  group: StaffContactGroup
) => `${getZoneReferentLabel(zone)} — ${ZONE_REFERENT_GROUP_LABELS[group]}`;

// Image of the mails for a referent without profile picture
export const getProfileImageBasePath = () =>
  `${process.env.AWSS3_URL || ''}${process.env.AWSS3_IMAGE_DIRECTORY || ''}`;

export const getReferentImageUrl = (userId: string, hasPicture: boolean) =>
  hasPicture
    ? `${getProfileImageBasePath()}${userId}.profile.jpg`
    : `${getProfileImageBasePath()}profile-placeholder.png`;
