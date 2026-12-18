import { getZoneDisplayLabel } from 'src/utils/constants/zones';
import { ZoneName } from 'src/utils/types/zones.types';

describe('getZoneDisplayLabel', () => {
  it('returns "National" for the HZ zone', () => {
    expect(getZoneDisplayLabel(ZoneName.HZ)).toBe('National');
  });

  it('returns "National" when the zone is missing (defaults to HZ)', () => {
    expect(getZoneDisplayLabel(undefined)).toBe('National');
    expect(getZoneDisplayLabel(null)).toBe('National');
  });

  it('returns the zone unchanged for any other zone', () => {
    expect(getZoneDisplayLabel(ZoneName.IDF)).toBe(ZoneName.IDF);
    expect(getZoneDisplayLabel(ZoneName.AURA)).toBe(ZoneName.AURA);
  });
});
