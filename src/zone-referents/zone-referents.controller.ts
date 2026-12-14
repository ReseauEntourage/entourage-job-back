import {
  BadRequestException,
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
import {
  ZoneReferentErrorCodes,
  ZoneReferentsService,
} from './zone-referents.service';

// Names the faulty field with an explicit code, so that the back office
// does not depend on the default messages of class-validator
const updateValidationPipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  exceptionFactory: (errors) => {
    const messages = errors.flatMap(({ constraints }) =>
      Object.values(constraints ?? {})
    );
    const isInvalid = (property: string) =>
      errors.some((error) => error.property === property);
    let error: string = ZoneReferentErrorCodes.INVALID_BODY;
    if (isInvalid('contactEmail')) {
      error = ZoneReferentErrorCodes.INVALID_CONTACT_EMAIL;
    } else if (isInvalid('userId')) {
      error = ZoneReferentErrorCodes.INVALID_REFERENT;
    }
    return new BadRequestException({ error, message: messages });
  },
});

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
    @Body(updateValidationPipe)
    dto: UpdateZoneReferentDto,
    @UserPayload('id') adminId: string
  ) {
    return this.zoneReferentsService.update(zone, group, dto, adminId);
  }
}
