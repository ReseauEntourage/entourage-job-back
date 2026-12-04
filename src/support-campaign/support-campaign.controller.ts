import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  Post,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserPayload } from 'src/auth/guards';
import { UserPermissions, UserPermissionsGuard } from 'src/users/guards';
import { Permissions } from 'src/users/users.types';
import { SendSupportCampaignDto } from './dto/send-support-campaign.dto';
import { SupportCampaignService } from './support-campaign.service';
import {
  SupportCampaignDto,
  SupportCampaignSendResultDto,
} from './support-campaign.types';

const bodyPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

/**
 * Year-end support campaign, for coaches only. These routes are the only way
 * to start a conversation without completed eLearning and outside the daily
 * conversation limit: `POST /messaging/messages` is unchanged.
 */
@ApiTags('Support campaign')
@ApiBearerAuth()
@Controller('support-campaign')
export class SupportCampaignController {
  constructor(
    private readonly supportCampaignService: SupportCampaignService
  ) {}

  @UserPermissions(Permissions.COACH)
  @UseGuards(UserPermissionsGuard)
  @Get()
  async getCampaign(
    @UserPayload('id', new ParseUUIDPipe()) userId: string
  ): Promise<SupportCampaignDto> {
    return this.supportCampaignService.getCampaign(userId);
  }

  /** Light state for the dashboard banner: no candidate selection */
  @UserPermissions(Permissions.COACH)
  @UseGuards(UserPermissionsGuard)
  @Get('status')
  async getStatus(
    @UserPayload('id', new ParseUUIDPipe()) userId: string
  ): Promise<Pick<SupportCampaignDto, 'status'>> {
    return this.supportCampaignService.getStatus(userId);
  }

  @UserPermissions(Permissions.COACH)
  @UseGuards(UserPermissionsGuard)
  @Post('send')
  @HttpCode(HttpStatus.OK)
  async send(
    @UserPayload('id', new ParseUUIDPipe()) userId: string,
    @Body(bodyPipe) sendSupportCampaignDto: SendSupportCampaignDto
  ): Promise<SupportCampaignSendResultDto> {
    return this.supportCampaignService.send(userId, sendSupportCampaignDto);
  }
}
