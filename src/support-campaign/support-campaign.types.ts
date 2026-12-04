import { PublicProfileDto } from 'src/user-profiles/dto/public-profile.dto';

export const SupportCampaignStatuses = {
  /** Outside the campaign period, or no period configured */
  INACTIVE: 'inactive',
  /** Active campaign, but this user is not one of its target coaches */
  NOT_TARGETED: 'not_targeted',
  /** Targeted coach who has not sent yet */
  AVAILABLE: 'available',
  /** The coach already sent: the campaign is used up for them */
  SENT: 'sent',
} as const;

export type SupportCampaignStatus =
  (typeof SupportCampaignStatuses)[keyof typeof SupportCampaignStatuses];

export interface SupportCampaignRecipient {
  candidateId: string;
  conversationId: string;
  firstName: string;
}

export interface SupportCampaignDto {
  /** Candidates offered on the send page; only when `available` */
  candidates: PublicProfileDto[];
  /** Pre-filled message, `{prénom}` kept literal; only when `available` */
  defaultMessage: string | null;
  /** True when none of the candidates is from the coach's zone */
  isOtherZones: boolean;
  /** Candidates who received the message; only when `sent` */
  recipients: SupportCampaignRecipient[];
  status: SupportCampaignStatus;
}

export interface SupportCampaignSendResultDto {
  failed: string[];
  sent: SupportCampaignRecipient[];
}
