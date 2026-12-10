import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { MailsService } from 'src/mails/mails.service';
import { User } from 'src/users/models';
import { UsersService } from 'src/users/users.service';
import {
  SequelizeUniqueConstraintError,
  UserRole,
  UserRoles,
} from 'src/users/users.types';
import {
  ELEARNING_UNIT_ATTRIBUTES,
  ELEARNING_COMPLETION_ATTRIBUTES,
} from './elearning.attributes';
import { generateElearningUnitIncludes } from './elearning.includes';
import { ElearningCompletion } from './models/elearning-completion.model';
import { ElearningUnitRole } from './models/elearning-unit-role.model';
import { ElearningUnit } from './models/elearning-unit.model';

@Injectable()
export class ElearningService {
  private readonly logger = new Logger(ElearningService.name);
  constructor(
    @InjectModel(ElearningUnit)
    private elearningUnitModel: typeof ElearningUnit,
    @InjectModel(ElearningUnitRole)
    private elearningUnitRoleModel: typeof ElearningUnitRole,
    @InjectModel(ElearningCompletion)
    private elearningCompletionModel: typeof ElearningCompletion,
    readonly mailsService: MailsService,
    readonly usersService: UsersService
  ) {}

  /**
   * Find all elearning units with optional pagination and role filtering.
   * @param limit The maximum number of units to return
   * @param offset The number of units to skip
   * @param role Optional user role to filter units
   * @returns A promise that resolves to an array of ElearningUnit
   */
  async findAllUnits(
    limit: number,
    offset: number,
    userRole?: UserRole,
    userId?: string
  ): Promise<ElearningUnit[]> {
    return this.elearningUnitModel.findAll({
      attributes: ELEARNING_UNIT_ATTRIBUTES,
      include: generateElearningUnitIncludes({ userRole, userId }),
      limit,
      offset,
      order: [['order', 'ASC']],
    });
  }

  /**
   * Find an elearning completion by its ID.
   * @param completionId The ID of the elearning completion
   * @returns The found ElearningCompletion or null if not found
   */
  async findOneElearningCompletionById(
    completionId: string
  ): Promise<ElearningCompletion | null> {
    return this.elearningCompletionModel.findOne({
      where: { id: completionId },
      attributes: ELEARNING_COMPLETION_ATTRIBUTES,
    });
  }

  /**
   * Find or create an elearning completion for a user and unit. If a completion
   * already exists, it is returned as-is (a replay never mutates or re-triggers
   * side effects on the original completion).
   * @param userId The ID of the user
   * @param unitId The ID of the elearning unit
   * @param userRole The role of the current user
   * @returns The existing or newly created ElearningCompletion
   * @throws NotFoundException if the elearning unit does not exist
   * @throws ForbiddenException if the elearning unit does not belong to the user's role
   */
  async createElearningCompletion(
    userId: string,
    unitId: string,
    userRole: UserRole
  ) {
    // Check the unitId exists
    const unit = await this.elearningUnitModel.findByPk(unitId);
    if (!unit) {
      throw new NotFoundException('Elearning unit not found');
    }

    // Check the unit belongs to the current user's role
    const unitRole = await this.elearningUnitRoleModel.findOne({
      where: { unitId, role: userRole },
    });
    if (!unitRole) {
      throw new ForbiddenException(
        'Elearning unit does not belong to the user role'
      );
    }

    // Check if the completion already exists
    const existingCompletion = await this.elearningCompletionModel.findOne({
      where: { userId, unitId },
      attributes: ELEARNING_COMPLETION_ATTRIBUTES,
    });
    if (existingCompletion) {
      return existingCompletion;
    }

    // Create the completion. Two concurrent replays can both pass the
    // findOne check above; the unique (userId, unitId) constraint then
    // rejects the second create, so we fall back to returning the row the
    // other request just inserted instead of surfacing a 500.
    let completionId: string;
    try {
      const completion = await this.elearningCompletionModel.create({
        userId,
        unitId,
        validatedAt: new Date(),
      });
      completionId = completion.id;
    } catch (err) {
      if ((err as Error).name === SequelizeUniqueConstraintError) {
        return this.elearningCompletionModel.findOne({
          where: { userId, unitId },
          attributes: ELEARNING_COMPLETION_ATTRIBUTES,
        });
      }
      throw err;
    }

    await this.onElearningUnitCompleted(userId);

    return this.findOneElearningCompletionById(completionId);
  }

  async allUnitsNotCompletedByUser(user: User): Promise<ElearningUnit[]> {
    const userRole = user.role as UserRole;
    const units = await this.elearningUnitModel.findAll({
      attributes: ELEARNING_UNIT_ATTRIBUTES,
      include: generateElearningUnitIncludes({ userRole, userId: user.id }),
      order: [['order', 'ASC']],
    });
    return units.filter((unit) => {
      const completion = unit.userCompletions?.[0];
      return !completion || !completion.validatedAt;
    });
  }

  async hasCompletedAllUnits(userId: string, role: UserRole): Promise<boolean> {
    const units = await this.elearningUnitModel.findAll({
      attributes: ELEARNING_UNIT_ATTRIBUTES,
      include: generateElearningUnitIncludes({ userRole: role, userId }),
      order: [['order', 'ASC']],
    });
    if (units.length === 0) {
      return false;
    }
    return units.every((unit) => unit.userCompletions?.[0]?.validatedAt);
  }

  // -- PRIVATE METHODS --

  /**
   * This method is called when an elearning unit is completed by a user.
   * @param userId
   */
  private async onElearningUnitCompleted(userId: string) {
    const user = await this.usersService.findOne(userId);

    if (!user) {
      this.logger.error(
        `User with id ${userId} not found while processing onElearningUnitCompleted`
      );
      return;
    }

    // If the user is a candidate or coach, we check if they have completed all
    // elearning units and send them a congratulation mail if it's the case
    if (user.role === UserRoles.CANDIDATE || user.role === UserRoles.COACH) {
      try {
        const allCompleted = await this.hasCompletedAllUnits(
          userId,
          user.role as UserRole
        );
        this.logger.log(
          `User with id ${userId} has completed all elearning units: ${allCompleted}`
        );
        if (!allCompleted) {
          return;
        }

        // La mise à jour est attendue avant de répondre : le front recharge
        // /current juste après la dernière complétion pour débloquer le gate
        // de contact, il ne doit pas pouvoir lire un elearningCompletedAt
        // encore null.
        if (!user.elearningCompletedAt) {
          await this.usersService.updateWithoutReload(userId, {
            elearningCompletedAt: new Date(),
          });
          this.logger.log(
            `User with id ${userId} elearningCompletedAt updated`
          );
        }

        this.logger.log(
          `User with id ${userId} has completed all elearning units, sending congratulation mail`
        );
        // Le mail reste hors du chemin critique de la réponse
        this.mailsService
          .sendAllElearningUnitsCompletedMail(user)
          .catch((error) => {
            this.logger.error(
              `Failed to send elearning completion mail for userId=${userId}`,
              error instanceof Error ? error.stack : undefined
            );
          });
      } catch (error) {
        this.logger.error(
          `Failed to process onElearningUnitCompleted for userId=${userId}`,
          error instanceof Error ? error.stack : undefined
        );
      }
    }
  }
}
