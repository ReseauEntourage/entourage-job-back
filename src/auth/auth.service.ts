import { randomBytes } from 'crypto';
import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/sequelize';
import { MailsService } from 'src/mails/mails.service';
import { ProfileGenerationService } from 'src/profile-generation/profile-generation.service';
import { SessionsService } from 'src/sessions/sessions.service';
import { UserProfile } from 'src/user-profiles/models';
import { UserProfilesService } from 'src/user-profiles/user-profiles.service';
import { UpdateUserDto } from 'src/users/dto';
import { User } from 'src/users/models';
import { UsersService } from 'src/users/users.service';
import { UserRole } from 'src/users/users.types';
import { UsersStatsService } from 'src/users-stats/users-stats.service';
import { LoggedUser } from './auth.types';
import {
  ACCOUNT_ACTIVATION_TOKEN_PURPOSE,
  encryptOtp,
  encryptPassword,
  validateOtp,
  validatePassword,
} from './auth.utils';
import { CurrentUserDto, generateCurrentUserDto } from './dto/current-user.dto';
import {
  generateStaffContactDto,
  StaffContactDto,
} from './dto/staff-contact.dto';
import { AutologinToken } from './models/autologin-token.model';

const AUTOLOGIN_TOKEN_EXPIRATION_MS = 12 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private mailsService: MailsService,
    private jwtService: JwtService,
    @Inject(forwardRef(() => UsersStatsService))
    private usersStatsService: UsersStatsService,
    private profileGenerationService: ProfileGenerationService,
    private sessionService: SessionsService,
    @Inject(forwardRef(() => UsersService))
    private usersService: UsersService,
    @Inject(forwardRef(() => UserProfilesService))
    private userProfileService: UserProfilesService,
    @InjectModel(AutologinToken)
    private autologinTokenModel: typeof AutologinToken
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findOneForJwtPayloadByEmail(email);
    if (user) {
      const { password: userPassword, salt: userSalt } =
        await this.usersService.findOneWithPassword(user.id);

      // An account without a password (e.g. a refered candidate who has not
      // finalized their account) can never sign in by password. Checked before
      // hashing: pbkdf2 throws on a null salt, which would surface as a 500.
      if (!userPassword || !userSalt) {
        return null;
      }

      if (validatePassword(password, userPassword, userSalt)) {
        return user;
      }
    }

    return null;
  }

  async login(
    id: string,
    expiration: string | number = '30d'
  ): Promise<LoggedUser> {
    const payload = {
      sub: id,
    };

    const token = this.jwtService.sign(payload, {
      secret: `${process.env.JWT_SECRET}`,
      expiresIn: expiration as JwtSignOptions['expiresIn'],
    });

    await this.usersService.updateWithoutReload(id, {
      lastConnection: new Date(),
    });

    return { token };
  }

  async getCurrentUser(
    userId: string,
    complete = false
  ): Promise<CurrentUserDto> {
    const currentUser = await this.findOneUserById(userId);
    const currentUserProfile = await this.findOneUserProfileById(
      userId,
      complete
    );
    const hasExtractedCvData = complete
      ? await this.profileGenerationService.hasExtractedCVData(
          currentUser.userProfile.id
        )
      : undefined;

    await this.sessionService.createOrUpdateSession(currentUser.id);

    return generateCurrentUserDto(
      currentUser,
      currentUserProfile,
      hasExtractedCvData,
      complete
    );
  }

  async getPublicStaffContactInfo(userId: string): Promise<StaffContactDto> {
    const user = await this.usersService.findOneWithRelations(userId);
    if (!user || !user.staffContact) {
      throw new NotFoundException();
    }
    return generateStaffContactDto(user.staffContact);
  }

  decodeJWT(token: string, ignoreExpiration?: boolean) {
    try {
      return this.jwtService.verify(token, {
        secret: `${process.env.JWT_SECRET}`,
        ignoreExpiration: ignoreExpiration,
      });
    } catch {
      return false;
    }
  }

  isValidResetToken(hashReset: string, saltReset: string, token: string) {
    if (hashReset && saltReset) {
      const { password } = this.decodeJWT(token);

      if (password) {
        return validatePassword(password, hashReset, saltReset);
      }
    }
    return false;
  }

  generateRandomPasswordInJWT(expiration: string | number = '1d') {
    const randomToken = randomBytes(128).toString('hex');
    const { salt, hash } = encryptPassword(randomToken);

    return {
      salt,
      hash,
      jwtToken: this.jwtService.sign(
        {
          password: randomToken,
        },
        {
          secret: process.env.JWT_SECRET,
          expiresIn: (expiration || '1d') as JwtSignOptions['expiresIn'],
        }
      ),
    };
  }

  async generateResetToken(userId: string) {
    const { hash, salt, jwtToken } = this.generateRandomPasswordInJWT('1d');

    const updatedUser = await this.usersService.update(userId, {
      hashReset: hash,
      saltReset: salt,
    });

    if (!updatedUser) {
      throw new NotFoundException();
    }

    return {
      updatedUser,
      token: jwtToken,
    };
  }

  async updateUser(id: string, updateUserDto: UpdateUserDto) {
    return this.usersService.update(id, updateUserDto);
  }

  async findOneUserComplete(id: string) {
    return this.usersService.findOneComplete(id);
  }

  async findOneUserByMail(email: string) {
    return this.usersService.findOneByMailWithRelations(email);
  }

  async findOneUserProfileByUserId(id: string, complete = false) {
    return await this.userProfileService.findOneByUserId(id, complete);
  }

  async findOneUserById(id: string) {
    return this.usersService.findOneWithRelations(id);
  }

  async findOneUserProfileById(
    id: string,
    complete = false
  ): Promise<UserProfile | null> {
    return await this.userProfileService.findOneByUserId(id, complete);
  }

  async sendPasswordResetLinkMail(user: User, token: string) {
    return this.mailsService.sendPasswordResetLinkMail(user, token);
  }

  async sendVerificationMail(user: User, token: string) {
    return this.mailsService.sendVerificationMail(user, token);
  }

  async sendRefererCandidateHasVerifiedAccountMail(candidate: User) {
    return this.mailsService.sendRefererCandidateHasVerifiedAccountMail(
      candidate
    );
  }

  /**
   * Issues a new activation token and sends the refered candidate the mail
   * pointing at `/finaliser-compte`. `referer` must be loaded as a root
   * user: the mail reads `referer.organization`, which the nested
   * `candidate.referer` relation does not include.
   */
  async sendReferedCandidateFinalizeAccountMail(
    candidate: User,
    referer: User
  ) {
    const token = this.generateAccountActivationToken(candidate);
    return this.mailsService.sendReferedCandidateFinalizeAccountMail(
      referer,
      candidate,
      token
    );
  }

  generateAccountActivationToken(user: User) {
    return this.jwtService.sign(
      { sub: user.id, purpose: ACCOUNT_ACTIVATION_TOKEN_PURPOSE },
      {
        secret: process.env.JWT_SECRET,
        expiresIn: '7d',
      }
    );
  }

  async generateVerificationToken(user: User) {
    return this.jwtService.sign(
      { sub: user.id },
      {
        secret: process.env.JWT_SECRET,
        expiresIn: '7d',
      }
    );
  }

  async generateAndSendVerificationWithOtp(user: User) {
    const token = await this.generateVerificationToken(user);
    const plainOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const { hash, salt } = encryptOtp(plainOtp);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await this.usersService.updateWithoutReload(user.id, {
      otpCode: hash,
      otpSalt: salt,
      otpExpiresAt: expiresAt,
    });
    await this.mailsService.sendVerificationMail(user, token, plainOtp);
  }

  async verifyOtp(email: string, code: string): Promise<LoggedUser> {
    const user = await this.usersService.findOneByMailWithOtp(email);
    if (!user) {
      throw new NotFoundException();
    }
    if (!user.otpCode || !user.otpSalt || !user.otpExpiresAt) {
      throw new BadRequestException('OTP_INVALID');
    }
    if (new Date() > user.otpExpiresAt) {
      throw new BadRequestException('OTP_EXPIRED');
    }
    if (!validateOtp(code, user.otpCode, user.otpSalt)) {
      throw new BadRequestException('OTP_INVALID');
    }
    await this.updateUser(user.id, {
      isEmailVerified: true,
      otpCode: null,
      otpSalt: null,
      otpExpiresAt: null,
    });
    if (!user.lastConnection) {
      const updatedUser = await this.findOneUserComplete(user.id);
      await this.sendWelcomeMail(updatedUser);
    }
    return this.login(user.id);
  }

  async sendWelcomeMail(user: User) {
    return this.mailsService.sendWelcomeMail(user);
  }

  /**
   * Generates a one-time autologin token for a given user, usable by any transactional
   * email scoped to a single recipient (new message notification, checkin invitation, ...).
   * The token itself carries no destination: the caller fixes the destination at
   * generation time by embedding the token in whichever URL it builds (e.g.
   * `mails.service.ts`), and `consumeAutologinToken` never accepts a destination
   * parameter — so there is no way to redirect a token towards a destination other than
   * the one the issuing email already links to. The plain token embeds the created row's
   * id (used for lookup) and a random secret (validated against `tokenHash`/`salt`),
   * following the same never-store-in-clear principle as `hashReset`/`saltReset`.
   */
  async generateAutologinToken(
    userId: string,
    expirationMs: number = AUTOLOGIN_TOKEN_EXPIRATION_MS
  ): Promise<string> {
    const secret = randomBytes(32).toString('hex');
    const { hash, salt } = encryptPassword(secret);

    const autologinToken = await this.autologinTokenModel.create({
      userId,
      tokenHash: hash,
      salt,
      expiresAt: new Date(Date.now() + expirationMs),
    });

    return `${autologinToken.id}.${secret}`;
  }

  /**
   * Validates and immediately consumes an autologin token, then logs the
   * associated user in — same exit mechanism as `verifyOtp`.
   */
  async consumeAutologinToken(token: string): Promise<LoggedUser> {
    const [id, secret] = token.split('.');
    const autologinToken = id
      ? await this.autologinTokenModel.findByPk(id)
      : null;

    if (!autologinToken || !secret) {
      throw new UnauthorizedException('AUTOLOGIN_TOKEN_INVALID');
    }
    if (autologinToken.consumedAt) {
      throw new UnauthorizedException('AUTOLOGIN_TOKEN_ALREADY_USED');
    }
    if (new Date() > autologinToken.expiresAt) {
      throw new UnauthorizedException('AUTOLOGIN_TOKEN_EXPIRED');
    }
    if (
      !validatePassword(secret, autologinToken.tokenHash, autologinToken.salt)
    ) {
      throw new UnauthorizedException('AUTOLOGIN_TOKEN_INVALID');
    }

    const [affectedCount] = await this.autologinTokenModel.update(
      { consumedAt: new Date() },
      { where: { id: autologinToken.id, consumedAt: null } }
    );
    if (affectedCount === 0) {
      throw new UnauthorizedException('AUTOLOGIN_TOKEN_ALREADY_USED');
    }

    return this.login(autologinToken.userId);
  }

  async getUsersStats(userId: string, userRole: UserRole) {
    const user = await this.usersService.findOne(userId);
    return {
      createdAt: user.createdAt,
      averageDelayResponse:
        await this.usersStatsService.getAverageDelayResponse(userId),
      responseRate: await this.usersStatsService.getResponseRate(userId),
      totalConversationWithMirrorRoleCount:
        await this.usersStatsService.getTotalConversationWithMirrorRoleCount(
          userId,
          userRole
        ),
    };
  }
}
