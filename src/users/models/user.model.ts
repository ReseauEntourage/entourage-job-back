import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsEmail as IsEmailClassValidator,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  AfterCreate,
  AllowNull,
  BeforeCreate,
  BeforeUpdate,
  BelongsTo,
  BelongsToMany,
  Column,
  CreatedAt,
  DataType,
  Default,
  DeletedAt,
  ForeignKey,
  HasMany,
  HasOne,
  IsEmail,
  IsUUID,
  Length,
  PrimaryKey,
  Table,
  Unique,
  UpdatedAt,
} from 'sequelize-typescript';
import {
  type Gender,
  Genders,
  OnboardingStatus,
  RolesWithOrganization,
  type UserRole,
  UserRoles,
} from '../users.types';
import { capitalizeNameAndTrim, isRoleIncluded } from '../users.utils';
import { CompanyInvitation } from 'src/companies/models/company-invitation.model';
import { CompanyUser } from 'src/companies/models/company-user.model';
import { Company } from 'src/companies/models/company.model';
import { UserFeatureFlag } from 'src/feature-flags/models/user-feature-flag.model';
import { UserAchievement } from 'src/gamification/models';
import { Conversation, ConversationParticipant } from 'src/messaging/models';
import { Organization } from 'src/organizations/models';
import { ReadDocument } from 'src/read-documents/models';
import { UserProfile } from 'src/user-profiles/models';
import { UserSocialSituation } from 'src/user-social-situations/models/user-social-situation.model';
import {
  WhatsappCandidateByZone,
  WhatsappCoachByZone,
} from 'src/utils/constants/whatsapp-groups';
import { HistorizedModel } from 'src/utils/types';
import {
  type InternalStaffContact,
  StaffContactGroup,
  ZoneName,
} from 'src/utils/types/zones.types';
import { resolveStaffContact } from 'src/zone-referents/zone-referents.resolver';

@Table({ tableName: 'Users' })
export class User extends HistorizedModel {
  @IsUUID(4)
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column
  id: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  @IsUUID(4)
  @ForeignKey(() => Organization)
  @AllowNull(true)
  @Column
  OrganizationId: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  @IsUUID(4)
  @ForeignKey(() => User)
  @AllowNull(true)
  @Column
  refererId: string;

  @ApiProperty()
  @IsString()
  @AllowNull(false)
  @Length({ min: 1, max: 40 })
  @Column
  firstName: string;

  @ApiProperty()
  @IsString()
  @Length({ min: 1, max: 40 })
  @AllowNull(false)
  @Column
  lastName: string;

  @ApiProperty()
  @IsEmailClassValidator({
    blacklisted_chars: '"\'`$&*()=[]{};:<>?,\\^',
    allow_utf8_local_part: false,
  })
  @IsEmail
  @AllowNull(false)
  @Unique
  @Column
  email: string;

  @ApiProperty()
  @IsString()
  @AllowNull(false)
  @Default(UserRoles.CANDIDATE)
  @Column
  role: UserRole;

  // Null until the user has chosen a password (e.g. a refered candidate who has
  // not finalized their account yet).
  @ApiProperty()
  @AllowNull(true)
  @Column
  password: string; // hash

  @ApiProperty()
  @AllowNull(true)
  @Column
  salt: string;

  @ApiProperty()
  @IsNumber()
  @AllowNull(false)
  @Default(Genders.OTHER)
  @Column
  gender: Gender;

  @ApiProperty()
  @IsString()
  @AllowNull(true)
  @Length({ min: 0, max: 30 })
  @Column
  phone: string;

  @ApiProperty()
  @AllowNull(true)
  @Column
  lastConnection: Date;

  @ApiProperty()
  @AllowNull(true)
  @Column
  hashReset: string;

  @ApiProperty()
  @AllowNull(true)
  @Column
  saltReset: string;

  @AllowNull(true)
  @Column
  otpCode: string;

  @AllowNull(true)
  @Column
  otpSalt: string;

  @AllowNull(true)
  @Column
  otpExpiresAt: Date;

  @ApiProperty()
  @IsString()
  @AllowNull(true)
  @Column
  zone: ZoneName;

  @ApiProperty()
  @IsBoolean()
  @Column
  isEmailVerified: boolean;

  @IsEnum(OnboardingStatus)
  @Default(OnboardingStatus.NOT_STARTED)
  @IsOptional()
  @Column(DataType.ENUM(...Object.values(OnboardingStatus)))
  onboardingStatus: OnboardingStatus;

  @AllowNull(true)
  @Column
  onboardingCompletedAt: Date;

  @AllowNull(true)
  @Column
  elearningCompletedAt: Date;

  // Set once when the user closes the dashboard donation block for good
  @AllowNull(true)
  @Column
  donationBlockDismissedAt: Date | null;

  // Help groups charter, common to every group and accepted only once
  @AllowNull(true)
  @Column
  helpGroupsCharterAcceptedAt: Date | null;

  // Date of the last weekly help groups digest: lower bound of the next one
  @AllowNull(true)
  @Column
  helpGroupsDigestSentAt: Date | null;

  @IsOptional()
  @IsDateString()
  @AllowNull(true)
  @Column
  onboardingWebinarSkippedAt: Date;

  @AllowNull(true)
  @Column
  linkedinId: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  linkedinAccessToken: string;

  @AllowNull(true)
  @Column(DataType.TEXT)
  linkedinRefreshToken: string;

  @AllowNull(true)
  @Column
  linkedinTokenExpiresAt: Date;

  /**
   * Local mirror of the linked Salesforce Contact Id (see salesforce-contact-identity-resolution
   * capability) - kept in sync at runtime and by the salesforce-contact-id-backfill job, so the
   * association can be read directly without a round-trip to Salesforce.
   */
  @AllowNull(true)
  @Column
  sfContactId: string;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;

  @DeletedAt
  deletedAt: Date;

  @Column(DataType.VIRTUAL)
  get whatsappZoneName(): string {
    const zone = this.getDataValue('zone') as ZoneName;
    const isCoach = this.getDataValue('role') === UserRoles.COACH;
    if (!zone) {
      return '';
    }
    return isCoach
      ? WhatsappCoachByZone[zone].name
      : WhatsappCandidateByZone[zone].name;
  }

  @Column(DataType.VIRTUAL)
  get whatsappZoneUrl(): string {
    const zone = this.getDataValue('zone') as ZoneName;
    const isCoach = this.getDataValue('role') === UserRoles.COACH;
    if (!zone) {
      return '';
    }
    return isCoach
      ? WhatsappCoachByZone[zone].url || ''
      : WhatsappCandidateByZone[zone].url || '';
  }

  /**
   * Get the staff contact information based on the user's zone and company admin status
   * Requires 'zone' and 'role' to be set on the User instance and 'company' to be loaded if applicable
   * @returns StaffContact information or undefined if zone is invalid
   */
  @Column(DataType.VIRTUAL)
  get staffContact(): InternalStaffContact | undefined {
    const zone = (this.getDataValue('zone') as ZoneName) || ZoneName.HZ;
    // Check if companies association is loaded
    const hasCompanies = this.companies !== undefined;

    let staffContactGroup = StaffContactGroup.COACH; // Default to coach contact
    if (hasCompanies && this.company && this.company?.companyUser?.isAdmin) {
      staffContactGroup = StaffContactGroup.COMPANY; // Use company contact for company admins
    } else if (this.role === UserRoles.CANDIDATE) {
      staffContactGroup = StaffContactGroup.CANDIDATE; // Use candidate contact for candidates
    } else if (this.role === UserRoles.REFERER) {
      staffContactGroup = StaffContactGroup.REFERER; // Use referer contact for referers
    }

    // Served by the zone referents registry, with the legacy configuration as a fallback
    return resolveStaffContact(zone, staffContactGroup);
  }

  @Column(DataType.VIRTUAL)
  get whatsappZoneQR(): string {
    const zone = this.getDataValue('zone') as ZoneName;
    const isCoach = this.getDataValue('role') === UserRoles.COACH;
    if (!zone) {
      return '';
    }
    return isCoach
      ? WhatsappCoachByZone[zone].qr
      : WhatsappCandidateByZone[zone].qr;
  }

  @HasOne(() => UserSocialSituation, {
    foreignKey: 'userId',
    hooks: true,
  })
  userSocialSituation?: UserSocialSituation;

  @BelongsTo(() => Organization, 'OrganizationId')
  organization?: Organization;

  @BelongsTo(() => User, 'refererId')
  referer?: User;

  @HasOne(() => UserProfile, {
    foreignKey: 'userId',
    hooks: true,
  })
  userProfile: UserProfile;

  @HasMany(() => ReadDocument, 'UserId')
  readDocuments: ReadDocument[];

  @HasMany(() => UserAchievement, 'userId')
  achievements: UserAchievement[];

  @HasMany(() => UserFeatureFlag, 'userId')
  featureFlags: UserFeatureFlag[];

  @BelongsToMany(() => Conversation, {
    through: () => ConversationParticipant,
    foreignKey: 'userId',
    otherKey: 'conversationId',
  })
  conversations: Conversation[];

  @HasMany(() => User, 'refererId')
  referredCandidates: User[];

  @HasMany(() => CompanyUser)
  companyUsers: CompanyUser[];

  companyUser: CompanyUser;

  @BelongsToMany(() => Company, {
    through: () => CompanyUser,
    foreignKey: 'userId',
    otherKey: 'companyId',
    as: 'companies',
  })
  companies: Company[];

  @Column({
    type: DataType.VIRTUAL,
    get(this: User) {
      return this.companies && this.companies.length > 0
        ? this.companies[0]
        : null;
    },
  })
  company: Company | null;

  @HasMany(() => CompanyInvitation, {
    foreignKey: 'userId',
    as: 'invitations',
  })
  companyInvitations: CompanyInvitation[];

  toJSON() {
    const attributes = this.get({ plain: true });
    const {
      companies,
      password,
      salt,
      hashReset,
      saltReset,
      linkedinAccessToken,
      linkedinRefreshToken,
      otpCode,
      otpSalt,
      otpExpiresAt,
      ...rest
    } = attributes;
    return {
      ...rest,
      company:
        this.companies && this.companies.length > 0 ? this.companies[0] : null,
    };
  }

  @BeforeCreate
  @BeforeUpdate
  static trimValues(user: User) {
    const { firstName, lastName, email, role } = user;
    user.role = role || UserRoles.CANDIDATE;
    user.email = email.toLowerCase();
    user.firstName = capitalizeNameAndTrim(firstName);
    user.lastName = capitalizeNameAndTrim(lastName);
  }

  @AfterCreate
  static async createAssociations(createdUser: User) {
    await UserProfile.create(
      {
        userId: createdUser.id,
      },
      { hooks: true }
    );
  }

  @BeforeUpdate
  static async setOnboardingCompletedAt(userToUpdate: User) {
    if (!userToUpdate.changed('onboardingStatus')) {
      return;
    }

    const previousOnboardingStatus = userToUpdate.previous(
      'onboardingStatus'
    ) as OnboardingStatus | undefined;

    if (
      userToUpdate.onboardingStatus === OnboardingStatus.COMPLETED &&
      previousOnboardingStatus !== OnboardingStatus.COMPLETED &&
      !userToUpdate.onboardingCompletedAt
    ) {
      userToUpdate.onboardingCompletedAt = new Date();
    }
  }

  @BeforeUpdate
  static async manageRoleChange(userToUpdate: User) {
    const previousUserValues: Partial<User> = userToUpdate.previous();
    if (
      userToUpdate &&
      userToUpdate.role &&
      previousUserValues &&
      previousUserValues.role !== undefined &&
      previousUserValues.role !== userToUpdate.role &&
      isRoleIncluded(RolesWithOrganization, previousUserValues.role) &&
      !isRoleIncluded(RolesWithOrganization, userToUpdate.role)
    ) {
      await User.update(
        {
          OrganizationId: null,
        },
        {
          where: {
            id: userToUpdate.id,
          },
        }
      );
    }
  }
}
