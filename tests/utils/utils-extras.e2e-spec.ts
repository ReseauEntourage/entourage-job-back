import fs from 'fs';
import { RedisKeys } from 'src/utils/constants/redis';
import { WhatsappCoachByZone } from 'src/utils/constants/whatsapp-groups';
import { Zones } from 'src/utils/constants/zones';
import { detectPdftocairoPath } from 'src/utils/misc/pdf-to-cairo';
import { trimString } from 'src/utils/transforms';
import { ZoneName } from 'src/utils/types/zones.types';
import { convertYesNoToBoolean } from 'src/utils/yesNo';

describe('zones', () => {
  it('describes every zone with its name, its Salesforce branches and its suffix', () => {
    for (const zoneName of Object.values(ZoneName)) {
      const zone = Zones[zoneName];
      expect(zone.name).toBe(zoneName);
      expect(zone.sfLocalBranchNames.length).toBeGreaterThanOrEqual(0);
      expect(zone.suffix).toEqual(expect.any(String));
    }
  });

  it('no longer carries a hard-coded staff contact', () => {
    for (const zoneName of Object.values(ZoneName)) {
      expect(Zones[zoneName]).not.toHaveProperty('staffContact');
    }
  });
});

describe('convertYesNoToBoolean', () => {
  it('maps yes/no to booleans and anything else to null', () => {
    expect(convertYesNoToBoolean('yes')).toBe(true);
    expect(convertYesNoToBoolean('no')).toBe(false);
    expect(convertYesNoToBoolean('jnspr')).toBeNull();
    expect(convertYesNoToBoolean(undefined)).toBeNull();
  });
});

describe('trimString', () => {
  it('trims strings and leaves other values untouched', () => {
    expect(trimString({ value: '  hello  ' })).toBe('hello');
    expect(trimString({ value: '   ' })).toBe('');
    expect(trimString({ value: 12 })).toBe(12);
    expect(trimString({ value: undefined })).toBeUndefined();
  });
});

describe('detectPdftocairoPath', () => {
  afterEach(() => jest.restoreAllMocks());

  it('returns the first existing candidate path', () => {
    jest
      .spyOn(fs, 'existsSync')
      .mockImplementation((path) => path === '/usr/local/bin/pdftocairo');

    expect(detectPdftocairoPath()).toBe('/usr/local/bin/pdftocairo');
  });

  it('throws when pdftocairo is installed nowhere', () => {
    jest.spyOn(fs, 'existsSync').mockReturnValue(false);

    expect(() => detectPdftocairoPath()).toThrow('pdftocairo introuvable');
  });
});

describe('constants', () => {
  it('exposes a namespaced redis key for the AI assistant rate limit', () => {
    expect(RedisKeys.RL_AI_ASSISTANT).toBe('rl-ai-assistant:');
  });

  it('declares a WhatsApp group (name and QR code) for every zone', () => {
    for (const zoneName of Object.values(ZoneName)) {
      expect(WhatsappCoachByZone[zoneName].name).toEqual(expect.any(String));
      expect(WhatsappCoachByZone[zoneName].qr).toMatch(/^\/static\/img\//);
    }
  });
});
