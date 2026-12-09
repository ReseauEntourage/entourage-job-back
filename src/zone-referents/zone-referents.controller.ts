import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserPayload } from 'src/auth/guards';
import { UserPermissions, UserPermissionsGuard } from 'src/users/guards';
import { Permissions } from 'src/users/users.types';
import { UpdateZoneReferentDto } from './dto';
import { ZoneReferentsService } from './zone-referents.service';

/**
 * Back office page « Référents », reserved to Entourage admins.
 * `UserPermissionsGuard` reads the handler metadata only: every route must
 * carry its own `@UserPermissions`.
 */
@ApiTags('Zone referents')
@ApiBearerAuth()
@Controller('zone-referents')
export class ZoneReferentsController {
  constructor(private readonly zoneReferentsService: ZoneReferentsService) {}

  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Get()
  async findAll() {
    return this.zoneReferentsService.findAll();
  }

  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Get('admins')
  async searchAdmins(@Query('search') search?: string) {
    return this.zoneReferentsService.searchAdmins(search);
  }

  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Put(':zone/:group')
  async update(
    @Param('zone') zone: string,
    @Param('group') group: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdateZoneReferentDto,
    @UserPayload('id') adminId: string
  ) {
    return this.zoneReferentsService.update(zone, group, dto, adminId);
  }
}
