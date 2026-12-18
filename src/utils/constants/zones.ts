import { SfLocalBranchName } from '../types/local-branches.types';
import { Zone, ZoneName, ZoneSuffix } from '../types/zones.types';

export const Zones: { [key in ZoneName]: Zone } = {
  [ZoneName.IDF]: {
    name: ZoneName.IDF,
    sfLocalBranchNames: [SfLocalBranchName.PARIS],
    suffix: ZoneSuffix.PARIS,
  },
  [ZoneName.AURA]: {
    name: ZoneName.AURA,
    sfLocalBranchNames: [SfLocalBranchName.LYON],
    suffix: ZoneSuffix.LYON,
  },
  [ZoneName.NORD]: {
    name: ZoneName.NORD,
    sfLocalBranchNames: [SfLocalBranchName.LILLE],
    suffix: ZoneSuffix.LILLE,
  },
  [ZoneName.BRETAGNE]: {
    name: ZoneName.BRETAGNE,
    sfLocalBranchNames: [SfLocalBranchName.RENNES],
    suffix: ZoneSuffix.RENNES,
  },

  // To be removed in the future, in favor of Bretagne zone but can't be done now
  // due to the fact that only the zone is stored in DB and we need a local branch
  // to sync in Salesforce
  [ZoneName.LORIENT]: {
    name: ZoneName.LORIENT,
    sfLocalBranchNames: [SfLocalBranchName.LORIENT],
    suffix: ZoneSuffix.RENNES,
  },
  [ZoneName.SUDOUEST]: {
    name: ZoneName.SUDOUEST,
    sfLocalBranchNames: [SfLocalBranchName.BORDEAUX],
    suffix: ZoneSuffix.SUDOUEST,
  },
  [ZoneName.HZ]: {
    name: ZoneName.HZ,
    sfLocalBranchNames: [SfLocalBranchName.HZ],
    suffix: ZoneSuffix.HZ,
  },
};

/**
 * "HORS ZONE" (HZ) is displayed as "National" rather than its literal zone
 * name — the enum value itself is not renamed (still stored/compared as
 * ZoneName.HZ everywhere else).
 */
export const getZoneDisplayLabel = (
  zone: ZoneName | string | null | undefined
): string => {
  const resolvedZone = zone || ZoneName.HZ;
  return resolvedZone === ZoneName.HZ ? 'National' : resolvedZone;
};
