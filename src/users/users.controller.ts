import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  InternalServerErrorException,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Put,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { encryptPassword, validatePassword } from 'src/auth/auth.utils';
import { UserPayload } from 'src/auth/guards';
import { PasswordPolicyService } from 'src/auth/password-policy/password-policy.service';
import {
  UpdateUserDto,
  UpdateUserRestrictedDto,
  UpdateUserRestrictedPipe,
} from 'src/users/dto';
import { isValidPhone } from 'src/utils/misc';
import type { FilterParams } from 'src/utils/types';
import { ZoneReferentsService } from 'src/zone-referents/zone-referents.service';
import {
  Self,
  SelfGuard,
  UserPermissions,
  UserPermissionsGuard,
} from './guards';
import { AdminOverride } from './guards/admin-override.decorator';
import { User } from './models';

import { UsersService } from './users.service';
import {
  MemberFilterKey,
  Permissions,
  SequelizeUniqueConstraintError,
  UserRole,
  UserRoles,
} from './users.types';
import { isRoleIncluded } from './users.utils';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly passwordPolicyService: PasswordPolicyService,
    private readonly zoneReferentsService: ZoneReferentsService
  ) {}

  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Get('members')
  async findMembers(
    @Query('limit', new ParseIntPipe())
    limit: number,
    @Query('offset', new ParseIntPipe())
    offset: number,
    @Query('query')
    search: string,
    @Query('role')
    role: UserRole[],
    @Query()
    query: FilterParams<MemberFilterKey>
  ) {
    if (!role) {
      throw new BadRequestException();
    }

    if (isRoleIncluded([UserRoles.CANDIDATE], role)) {
      return this.usersService.findAllCandidateMembers({
        ...query,
        limit,
        offset,
        search,
      });
    }

    if (isRoleIncluded([UserRoles.COACH], role)) {
      return this.usersService.findAllCoachMembers({
        ...query,
        limit,
        offset,
        search,
      });
    }

    if (isRoleIncluded([UserRoles.REFERER], role)) {
      return this.usersService.findAllRefererMembers({
        ...query,
        limit,
        offset,
        search,
      });
    }

    throw new BadRequestException();
  }

  @Put('me/company')
  async updateUserCompany(
    @UserPayload('id') userId: string,
    @Body('companyName')
    companyName: string | null
  ) {
    const user = await this.usersService.findOneWithCompanyUsers(userId);
    if (user.role !== UserRoles.COACH) {
      throw new ForbiddenException();
    }
    try {
      await this.usersService.linkCompany(user, companyName);
    } catch {
      throw new InternalServerErrorException('Could not link user to company');
    }
  }

  @Put('me/password')
  async updatePassword(
    @UserPayload('email') email: string,
    @Body('oldPassword') oldPassword: string,
    @Body('newPassword') newPassword: string
  ) {
    const user = await this.usersService.findOneByMail(email);
    if (!user) {
      throw new UnauthorizedException();
    }

    const { salt: oldSalt, password } = await this.usersService.findOneComplete(
      user.id
    );

    // No current password to check against: pbkdf2 would throw on a null salt.
    if (!password || !oldSalt) {
      throw new UnauthorizedException();
    }

    const validated = validatePassword(oldPassword, password, oldSalt);

    if (!validated) {
      throw new UnauthorizedException();
    }

    await this.passwordPolicyService.assertValidNewPassword(newPassword);

    const { hash, salt } = encryptPassword(newPassword);
    const updatedUser = await this.usersService.update(user.id, {
      password: hash,
      salt,
    });

    if (!updatedUser) {
      throw new NotFoundException();
    }

    return updatedUser;
  }

  @AdminOverride()
  @Self('params.id')
  @UseGuards(SelfGuard)
  @Put(':id')
  async updateUser(
    @Param('id', new ParseUUIDPipe()) userId: string,
    // Do not instantiante UpdateUserRestrictedPipe so that Request can be injected
    @Body(UpdateUserRestrictedPipe) updateUserDto: UpdateUserRestrictedDto
  ) {
    if (updateUserDto.phone && !isValidPhone(updateUserDto.phone)) {
      throw new BadRequestException();
    }

    const oldUser = await this.usersService.findOne(userId);

    // A zone referent must keep the Admin role: its lines must be reassigned first
    const newRole = (updateUserDto as { role?: UserRole }).role;
    if (
      oldUser?.role === UserRoles.ADMIN &&
      newRole !== undefined &&
      newRole !== UserRoles.ADMIN
    ) {
      await this.zoneReferentsService.assertIsNotReferent(
        userId,
        'removal of the Admin role'
      );
    }

    let updatedUser: User;
    try {
      updatedUser = await this.usersService.update(userId, updateUserDto);
    } catch (err) {
      if ((err as Error).name === SequelizeUniqueConstraintError) {
        throw new ConflictException();
      }
      throw err;
    }

    if (!updatedUser) {
      throw new NotFoundException();
    }

    // if the email is updated, we need to send a verification email
    if (updateUserDto.email && updateUserDto.email !== oldUser.email) {
      const updateUserIsEmailVerified: UpdateUserDto = {
        isEmailVerified: false,
      };
      const updatedUser = await this.usersService.update(
        userId,
        updateUserIsEmailVerified
      );
      if (!updatedUser) {
        throw new NotFoundException();
      }

      const token =
        await this.usersService.generateVerificationToken(updatedUser);
      this.usersService.sendVerificationMail(updatedUser, token);
    }

    // The contact shown to users follows the name of a referent account
    if (
      oldUser &&
      (updatedUser.firstName !== oldUser.firstName ||
        updatedUser.lastName !== oldUser.lastName)
    ) {
      await this.zoneReferentsService.notifyAccountChanged(userId);
    }

    return updatedUser;
  }
}
