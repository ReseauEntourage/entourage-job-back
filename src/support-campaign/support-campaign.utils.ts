import moment from 'moment';

/** Placeholder replaced by each candidate's first name, as typed by the coach. */
export const SUPPORT_CAMPAIGN_FIRST_NAME_PLACEHOLDER = '{prénom}';

/** Maximum number of candidates shown and reachable in one send. */
export const SUPPORT_CAMPAIGN_MAX_CANDIDATES = 7;

/** A coach is targeted when registered less than this many months before the start. */
export const SUPPORT_CAMPAIGN_MAX_SENIORITY_MONTHS = 3;

export interface SupportCampaignPeriod {
  endAt: Date;
  startAt: Date;
}

const parseDate = (value: string | undefined): Date | null => {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Campaign period read from `SUPPORT_CAMPAIGN_START_AT` and
 * `SUPPORT_CAMPAIGN_END_AT`. Null when either is missing or invalid, or when
 * the end is not after the start: the campaign is then inactive.
 */
export const getSupportCampaignPeriod = (
  env: NodeJS.ProcessEnv = process.env
): SupportCampaignPeriod | null => {
  const startAt = parseDate(env.SUPPORT_CAMPAIGN_START_AT);
  const endAt = parseDate(env.SUPPORT_CAMPAIGN_END_AT);
  if (!startAt || !endAt || endAt <= startAt) {
    return null;
  }
  return { startAt, endAt };
};

export const isSupportCampaignActive = (
  now: Date = new Date(),
  period: SupportCampaignPeriod | null = getSupportCampaignPeriod()
): boolean => !!period && now >= period.startAt && now < period.endAt;

/** Earliest registration date for a coach to be targeted. */
export const getSupportCampaignMinRegistrationDate = (
  period: SupportCampaignPeriod
): Date =>
  moment(period.startAt)
    .subtract(SUPPORT_CAMPAIGN_MAX_SENIORITY_MONTHS, 'months')
    .toDate();

/**
 * Default support message (spec scenario « Contenu du message par défaut »).
 * `{prénom}` stays literal: it is replaced per candidate at send time.
 */
export const buildSupportCampaignDefaultMessage = (
  coachFirstName: string
): string =>
  [
    `Bonjour ${SUPPORT_CAMPAIGN_FIRST_NAME_PLACEHOLDER},`,
    '',
    `Je suis ${coachFirstName}, coach bénévole sur Entourage Pro. En cette fin d'année, je voulais simplement vous adresser un mot de soutien.`,
    '',
    'Chercher un emploi demande du courage et de la persévérance. Je vous souhaite une belle année et plein de réussite dans vos projets professionnels.',
    '',
    'Meilleurs vœux,',
    coachFirstName,
  ].join('\n');

/**
 * Replaces every `{prénom}` with the candidate's first name. A literal
 * replacement on purpose: any other brace the coach typed is left as is.
 */
export const personalizeSupportCampaignMessage = (
  content: string,
  candidateFirstName: string
): string =>
  content
    .split(SUPPORT_CAMPAIGN_FIRST_NAME_PLACEHOLDER)
    .join(candidateFirstName);
