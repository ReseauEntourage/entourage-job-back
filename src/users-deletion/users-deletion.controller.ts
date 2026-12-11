import {
  Controller,
  Delete,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserPayload } from 'src/auth/guards';
import { MailsService } from 'src/mails/mails.service';
import { UserPermissions, UserPermissionsGuard } from 'src/users/guards';
import { Permissions } from 'src/users/users.types';
import { ZoneReferentsService } from 'src/zone-referents/zone-referents.service';
import { UsersDeletionService } from './users-deletion.service';

// TODO change to users
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersDeletionController {
  constructor(
    private readonly usersDeletionService: UsersDeletionService,
    private readonly mailService: MailsService,
    private readonly zoneReferentsService: ZoneReferentsService
  ) {}

  @Delete('me')
  async removeOwnUser(@UserPayload('id') userId: string) {
    await this.zoneReferentsService.assertIsNotReferent(userId, 'deletion');
    const user = await this.usersDeletionService.findOneUser(userId);

    const { userDeleted } =
      await this.usersDeletionService.deleteCompleteUser(user);

    if (userDeleted) {
      await this.mailService.sendUserDeletionEmail(user);
    }
    return { userDeleted };
  }

  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Delete(':id')
  async removeUser(@Param('id', new ParseUUIDPipe()) userId: string) {
    const user = await this.usersDeletionService.findOneUser(userId);

    if (!user) {
      throw new NotFoundException();
    }

    await this.zoneReferentsService.assertIsNotReferent(userId, 'deletion');

    const { userDeleted } =
      await this.usersDeletionService.deleteCompleteUser(user);

    return { userDeleted };
  }
}
