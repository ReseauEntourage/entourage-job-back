import { randomBytes } from 'crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Post,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { encryptPassword } from 'src/auth/auth.utils';
import { Public, UserPayload } from 'src/auth/guards';
import { PasswordPolicyService } from 'src/auth/password-policy/password-policy.service';
import {
  COMPANY_USER_ROLE_CAN_BE_ADMIN,
  CompanyUserRole,
} from 'src/companies/company-user.utils';
import { MailjetContactSource } from 'src/external-services/mailjet/mailjet.types';
import { UserProfilesService } from 'src/user-profiles/user-profiles.service';
import { UserPermissions, UserPermissionsGuard } from 'src/users/guards';
import { User } from 'src/users/models';
import {
  OnboardingStatus,
  Permissions,
  RegistrableUserRoles,
  RolesWithOrganization,
  SequelizeUniqueConstraintError,
  UserRoles,
} from 'src/users/users.types';
import { isRoleIncluded } from 'src/users/users.utils';
import { getZoneNameFromDepartment, isValidPhone } from 'src/utils/misc';
import { convertYesNoToBoolean } from 'src/utils/yesNo';
import { Utm } from 'src/utm/models';
import {
  CreateUserDto,
  CreateUserPipe,
  CreateUserRegistrationDto,
  CreateUserRegistrationPipe,
  GetPreRegistrationCompatibleProfilesDto,
} from './dto';
import { CreateUserReferingDto } from './dto/create-user-refering.dto';
import { CreateUserReferingPipe } from './dto/create-user-refering.pipe';
import { UsersCreationService } from './users-creation.service';

function generateFakePassword() {
  return randomBytes(16).toString('hex');
}

// TODO change to users
@ApiTags('Users')
@Controller('users')
export class UsersCreationController {
  constructor(
    private readonly usersCreationService: UsersCreationService,
    private readonly userProfilesService: UserProfilesService,
    private readonly passwordPolicyService: PasswordPolicyService
  ) {}

  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Public()
  @Get('registration/compatible-profiles')
  async getPreRegistrationCompatibleProfiles(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    dto: GetPreRegistrationCompatibleProfilesDto
  ) {
    return this.userProfilesService.findPreRegistrationCompatibleProfiles(
      dto.role,
      dto.nudgeIds ?? [],
      dto.businessSectorIds ?? []
    );
  }

  @UserPermissions(Permissions.ADMIN)
  @UseGuards(UserPermissionsGuard)
  @Post()
  async createUser(@Body(new CreateUserPipe()) createUserDto: CreateUserDto) {
    if (
      (createUserDto.OrganizationId &&
        !isRoleIncluded(RolesWithOrganization, createUserDto.role)) ||
      (!createUserDto.OrganizationId &&
        isRoleIncluded(RolesWithOrganization, createUserDto.role))
    ) {
      throw new BadRequestException();
    }

    if (createUserDto.phone && !isValidPhone(createUserDto.phone)) {
      throw new BadRequestException();
    }

    const userRandomPassword = generateFakePassword();
    const { hash, salt } = encryptPassword(userRandomPassword);

    const {
      hash: hashReset,
      salt: saltReset,
      jwtToken,
    } = this.usersCreationService.generateRandomPasswordInJWT('30d');

    const userToCreate = {
      ...createUserDto,
      password: hash,
      salt,
      hashReset,
      saltReset,
    } as CreateUserDto;

    let createdUser: User;
    try {
      createdUser = await this.usersCreationService.createUser(userToCreate);
    } catch (err) {
      if ((err as Error).name === SequelizeUniqueConstraintError) {
        throw new ConflictException();
      }
      throw err;
    }

    await this.usersCreationService.sendNewAccountMail(createdUser, jwtToken);

    return this.usersCreationService.findOneUser(createdUser.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Public()
  @Post('registration')
  async createUserRegistration(
    @Body(new CreateUserRegistrationPipe())
    createUserRegistrationDto: CreateUserRegistrationDto
  ) {
    if (
      !isValidPhone(createUserRegistrationDto.phone) ||
      !isRoleIncluded(RegistrableUserRoles, createUserRegistrationDto.role)
    ) {
      throw new BadRequestException();
    }

    await this.passwordPolicyService.assertValidNewPassword(
      createUserRegistrationDto.password
    );

    const { hash, salt } = encryptPassword(createUserRegistrationDto.password);

    const zone = getZoneNameFromDepartment(
      createUserRegistrationDto.department
    );

    const userToCreate: Partial<User> = {
      firstName: createUserRegistrationDto.firstName,
      lastName: createUserRegistrationDto.lastName,
      email: createUserRegistrationDto.email,
      role: createUserRegistrationDto.role,
      gender: createUserRegistrationDto.gender,
      phone: createUserRegistrationDto.phone,
      OrganizationId: createUserRegistrationDto.organizationId,
      zone,
      password: hash,
      salt,
    };

    try {
      const { id: createdUserId } =
        await this.usersCreationService.createUser(userToCreate);

      await this.usersCreationService.updateUserProfileByUserId(createdUserId, {
        department: createUserRegistrationDto.department,
        nudges: createUserRegistrationDto.nudges,
        sectorOccupations: createUserRegistrationDto.sectorOccupations,
        currentJob: createUserRegistrationDto.currentJob,
        optInNewsletter: createUserRegistrationDto.optInNewsletter ?? false,
      });

      const createdUser =
        await this.usersCreationService.findOneUser(createdUserId);

      if (createUserRegistrationDto.invitationId) {
        // Link the invitation to the user
        await this.usersCreationService.linkInvitationToUser(
          createdUserId,
          createUserRegistrationDto.invitationId
        );

        try {
          // Send email to the company admin that the invitation has been used
          await this.usersCreationService.sendEmailCollaboratorInvitationUsed(
            createUserRegistrationDto.invitationId,
            createdUser
          );
        } catch (error) {
          console.error(
            'Failed to send collaborator invitation used email:',
            error
          );
        }
      }

      // Link the company if provided
      let companyId: string | null = null;
      let isCompanyAdmin = false;
      if (createUserRegistrationDto.companyName) {
        const company =
          await this.usersCreationService.findOrCreateCompanyByName(
            createUserRegistrationDto.companyName,
            createdUser,
            false // Do not create in external DB yet, will be done with the user creation
          );
        if (!company) {
          throw new NotFoundException('Company was not created properly');
        }
        companyId = company.id;
        // Check if a user is already linked to the company
        const existingCompanyUser =
          await this.usersCreationService.findOneCompanyUser(company.id);

        // If no user is linked, we can set the role as admin if applicable
        isCompanyAdmin =
          !existingCompanyUser &&
          COMPANY_USER_ROLE_CAN_BE_ADMIN.includes(
            createUserRegistrationDto.companyRole as CompanyUserRole
          );
        // Create the company user
        await this.usersCreationService.linkUserToCompany(
          createdUserId,
          company.id,
          createUserRegistrationDto.companyRole || CompanyUserRole.EMPLOYEE,
          isCompanyAdmin
        );

        // If user is set as company admin - update the user to make it not available to the rest of the community
        // This is to prevent the user from being displayed in the community list
        if (isCompanyAdmin) {
          // TODO: This is should be removed when the onboarding step for company admin creation is implemented in the new onboarding
          // - Set the onboardingStatus to completed in user because the company admin onboarding is not implemented yet (use legacy version)
          // - Set elearningCompletedAt because company admins have no eLearning units assigned, so the contact gate must not block them
          await this.usersCreationService.updateUserById(createdUserId, {
            onboardingStatus: OnboardingStatus.COMPLETED,
            elearningCompletedAt: new Date(),
          });

          await this.usersCreationService.updateUserProfileByUserId(
            createdUserId,
            {
              unavailableAt: new Date(),
            }
          );
        }
      }

      await this.usersCreationService.createExternalDBUser(createdUserId, {
        companyRole:
          createUserRegistrationDto.companyRole || CompanyUserRole.EMPLOYEE,
        birthDate: createUserRegistrationDto.birthDate,
        workingRight: createUserRegistrationDto.workingRight,
        gender: createUserRegistrationDto.gender,
        structure:
          createdUser.role === UserRoles.REFERER
            ? createdUser.organization.name
            : undefined,
        companyId,
        isCompanyAdmin,
      });

      await this.usersCreationService.updateUserSocialSituationByUserId(
        createdUserId,
        {
          materialInsecurity: convertYesNoToBoolean(
            createUserRegistrationDto.materialInsecurity
          ),
          networkInsecurity: convertYesNoToBoolean(
            createUserRegistrationDto.networkInsecurity
          ),
        }
      );

      // UTM
      const utmToCreate: Partial<Utm> = {
        userId: createdUserId,
        utmSource: createUserRegistrationDto.utmSource,
        utmMedium: createUserRegistrationDto.utmMedium,
        utmCampaign: createUserRegistrationDto.utmCampaign,
        utmTerm: createUserRegistrationDto.utmTerm,
        utmContent: createUserRegistrationDto.utmContent,
      };

      await this.usersCreationService.createUtm(utmToCreate);

      // Newsletter subscription
      if (createUserRegistrationDto.optInNewsletter) {
        await this.usersCreationService.sendContactToMailjet(
          createdUserId,
          MailjetContactSource.BACKOFFICE_EP
        );
      }

      // Referer
      if (createUserRegistrationDto.role === UserRoles.REFERER) {
        // TODO: This should be removed when the onboarding step for referer creation is implemented in the new onboarding
        // - Set the onboardingStatus to completed in user because the referer onboarding is not implemented yet (use legacy version)
        // - Set elearningCompletedAt because referers have no eLearning units assigned, so the contact gate must not block them
        await this.usersCreationService.updateUserById(createdUserId, {
          onboardingStatus: OnboardingStatus.COMPLETED,
          elearningCompletedAt: new Date(),
        });

        await this.usersCreationService.sendAdminNewRefererNotifications(
          createdUser
        );
      }

      await this.usersCreationService.sendVerificationMail(createdUser);

      return createdUser;
    } catch (err) {
      if (err instanceof ConflictException) {
        throw err;
      }
      if ((err as Error).name === SequelizeUniqueConstraintError) {
        console.error('Duplicate email error:', err);
        throw new ConflictException();
      }
      console.error('Error during user registration creation:', err);
      throw err;
    }
  }

  @UserPermissions(Permissions.REFERER)
  @UseGuards(UserPermissionsGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('referrals')
  async createUserRefering(
    @Body(new CreateUserReferingPipe())
    createUserReferingDto: CreateUserReferingDto,
    @UserPayload('id')
    refererId: string
  ) {
    if (!isValidPhone(createUserReferingDto.phone)) {
      throw new BadRequestException();
    }
    const referer = await this.usersCreationService.findOneUser(refererId);

    const zone = getZoneNameFromDepartment(createUserReferingDto.department);

    const userToCreate: Partial<User> = {
      refererId: referer.id,
      OrganizationId: referer.OrganizationId,
      firstName: createUserReferingDto.firstName,
      lastName: createUserReferingDto.lastName,
      email: createUserReferingDto.email,
      role: UserRoles.CANDIDATE,
      gender: createUserReferingDto.gender,
      phone: createUserReferingDto.phone,
      zone,
      // No password until the candidate picks one on `/finaliser-compte`.
      password: null,
      salt: null,
    };

    try {
      const { id: createdUserId } =
        await this.usersCreationService.createUser(userToCreate);

      await this.usersCreationService.updateUserProfileByUserId(createdUserId, {
        department: createUserReferingDto.department,
        nudges: createUserReferingDto.nudges,
        sectorOccupations: createUserReferingDto.sectorOccupations,
      });

      const createdUser =
        await this.usersCreationService.findOneUser(createdUserId);

      await this.usersCreationService.createExternalDBUser(createdUserId, {
        birthDate: createUserReferingDto.birthDate,
        workingRight: createUserReferingDto.workingRight,
        gender: createUserReferingDto.gender,
        refererId: referer.id,
      });

      await this.usersCreationService.updateUserSocialSituationByUserId(
        createdUserId,
        {
          materialInsecurity: convertYesNoToBoolean(
            createUserReferingDto.materialInsecurity
          ),
          networkInsecurity: convertYesNoToBoolean(
            createUserReferingDto.networkInsecurity
          ),
        }
      );

      await this.usersCreationService.sendFinalizeAccountReferedUser(
        createdUser,
        referer
      );

      await this.usersCreationService.sendAdminNewReferingNotifications(
        createdUser,
        referer
      );

      return createdUser;
    } catch (err) {
      if ((err as Error).name === SequelizeUniqueConstraintError) {
        throw new ConflictException();
      }
      throw err;
    }
  }
}
