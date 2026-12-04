import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { SUPPORT_CAMPAIGN_MAX_CANDIDATES } from '../support-campaign.utils';

export class SendSupportCampaignDto {
  // Same ceiling as `Message.content`
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(12000)
  content: string;

  @ApiProperty()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SUPPORT_CAMPAIGN_MAX_CANDIDATES)
  @ArrayUnique()
  @IsUUID(4, { each: true })
  candidateIds: string[];
}
