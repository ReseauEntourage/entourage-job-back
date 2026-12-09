import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Review } from 'src/common/reviews/models';
import { CompanyInvitation } from 'src/companies/models/company-invitation.model';
import { CompanyUser } from 'src/companies/models/company-user.model';
import { Company } from 'src/companies/models/company.model';
import { ElearningAnswer } from 'src/elearning/models/elearning-answer.model';
import { ElearningCompletion } from 'src/elearning/models/elearning-completion.model';
import { ElearningQuestion } from 'src/elearning/models/elearning-question.model';
import { ElearningUnitRole } from 'src/elearning/models/elearning-unit-role.model';
import { ElearningUnit } from 'src/elearning/models/elearning-unit.model';
import { Experience, ExperienceSkill } from 'src/experiences/models';
import { ExternalCv } from 'src/external-cvs/models/external-cv.model';
import { Formation, FormationSkill } from 'src/formations/models';
import { Media } from 'src/medias/models';
import {
  Conversation,
  ConversationParticipant,
  Message,
} from 'src/messaging/models';
import { Organization } from 'src/organizations/models';
import { OrganizationReferent } from 'src/organizations/models/organization-referent.model';
import { Revision, RevisionChange } from 'src/revisions/models';
import { Skill } from 'src/skills/models';
import {
  UserProfile,
  UserProfileSectorOccupation,
} from 'src/user-profiles/models';
import { UserProfileNudge } from 'src/user-profiles/models/user-profile-nudge.model';
import { UserProfileRecommendation } from 'src/user-profiles/models/user-profile-recommendation.model';
import { User, UserSocialSituation } from 'src/users/models';
import { Factory } from 'src/utils/types';

@Injectable()
export class DatabaseHelper {
  constructor(
    @InjectModel(User)
    private userModel: typeof User,
    @InjectModel(UserProfile)
    private userProfileModel: typeof UserProfile,
    @InjectModel(UserProfileSectorOccupation)
    private userProfileSectorOccupationModel: typeof UserProfileSectorOccupation,
    @InjectModel(UserProfileRecommendation)
    private userProfileRecommendationModel: typeof UserProfileRecommendation,
    @InjectModel(UserProfileNudge)
    private userProfileNudge: typeof UserProfileNudge,
    @InjectModel(Skill)
    private skillModel: typeof Skill,
    @InjectModel(Experience)
    private experienceModel: typeof Experience,
    @InjectModel(ExperienceSkill)
    private experienceSkillModel: typeof ExperienceSkill,
    @InjectModel(Formation)
    private formationModel: typeof Formation,
    @InjectModel(FormationSkill)
    private formationSkillModel: typeof FormationSkill,
    @InjectModel(Review)
    private reviewModel: typeof Review,
    @InjectModel(Organization)
    private organizationModel: typeof Organization,
    @InjectModel(OrganizationReferent)
    private organizationReferentModel: typeof OrganizationReferent,
    @InjectModel(Revision)
    private revisionModel: typeof Revision,
    @InjectModel(RevisionChange)
    private revisionChangeModel: typeof RevisionChange,
    @InjectModel(Message)
    private messageModel: typeof Message,
    @InjectModel(Conversation)
    private conversationModel: typeof Conversation,
    @InjectModel(ConversationParticipant)
    private conversationParticipantModel: typeof ConversationParticipant,
    @InjectModel(UserSocialSituation)
    private userSocialSituationModel: typeof UserSocialSituation,
    @InjectModel(Company)
    private companyModel: typeof Company,
    @InjectModel(CompanyUser)
    private companyUserModel: typeof CompanyUser,
    @InjectModel(CompanyInvitation)
    private companyInvitationModel: typeof CompanyInvitation,
    @InjectModel(ElearningAnswer)
    private elearningAnswerModel: typeof ElearningAnswer,
    @InjectModel(ElearningQuestion)
    private elearningQuestionModel: typeof ElearningQuestion,
    @InjectModel(ElearningCompletion)
    private elearningCompletionModel: typeof ElearningCompletion,
    @InjectModel(ElearningUnitRole)
    private elearningUnitRoleModel: typeof ElearningUnitRole,
    @InjectModel(ElearningUnit)
    private elearningUnitModel: typeof ElearningUnit,
    @InjectModel(ExternalCv)
    private externalCvModel: typeof ExternalCv,
    @InjectModel(Media)
    private mediaModel: typeof Media
  ) {}

  async resetTestDB() {
    // A single TRUNCATE over every table: ~30 ms, against ~230 ms for one TRUNCATE
    // per model. CASCADE also empties the tables that reference them.
    const models = [
      this.elearningAnswerModel,
      this.elearningQuestionModel,
      this.elearningCompletionModel,
      this.elearningUnitRoleModel,
      this.elearningUnitModel,
      this.messageModel,
      this.conversationParticipantModel,
      this.conversationModel,
      this.revisionChangeModel,
      this.revisionModel,
      this.userProfileSectorOccupationModel,
      this.userProfileNudge,
      this.userProfileRecommendationModel,
      this.experienceSkillModel,
      this.formationModel,
      this.formationSkillModel,
      this.skillModel,
      this.experienceModel,
      this.reviewModel,
      this.organizationModel,
      this.organizationReferentModel,
      this.userSocialSituationModel,
      this.externalCvModel,
      this.mediaModel,
      this.userProfileModel,
      this.userModel,
      this.companyUserModel,
      this.companyInvitationModel,
      this.companyModel,
    ];
    const tables = models
      .map((model) => `"${model.getTableName() as string}"`)
      .join(', ');

    // Errors are thrown on purpose: a test must not run on a database that was
    // not emptied.
    await this.userModel.sequelize.query(`TRUNCATE ${tables} CASCADE`);
  }

  async createEntities<
    F extends Factory<Awaited<ReturnType<F['create']>>>,
    A extends Parameters<F['create']>,
  >(factory: F, n: number, ...args: A) {
    const promises: Promise<Awaited<ReturnType<F['create']>>>[] = [];
    for (let i = 0; i < n; i += 1) {
      promises.push(factory.create(...args));
    }

    return Promise.all(promises);
  }
}
