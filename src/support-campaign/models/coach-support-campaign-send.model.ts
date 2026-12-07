import {
  AllowNull,
  BelongsTo,
  Column,
  CreatedAt,
  DataType,
  Default,
  ForeignKey,
  IsUUID,
  Model,
  PrimaryKey,
  Table,
  UpdatedAt,
} from 'sequelize-typescript';
import { Conversation } from 'src/messaging/models/conversation.model';
import { User } from 'src/users/models';

/**
 * A support message a coach successfully sent to a candidate from the
 * year-end support campaign (capability `coach-christmas-support-campaign`).
 * At least one row for a coach means the campaign is used up for them.
 */
@Table({ tableName: 'CoachSupportCampaignSends' })
export class CoachSupportCampaignSend extends Model {
  @IsUUID(4)
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column
  id: string;

  @IsUUID(4)
  @ForeignKey(() => User)
  @AllowNull(false)
  @Column
  coachId: string;

  @IsUUID(4)
  @ForeignKey(() => User)
  @AllowNull(false)
  @Column
  candidateId: string;

  @IsUUID(4)
  @ForeignKey(() => Conversation)
  @AllowNull(false)
  @Column
  conversationId: string;

  @BelongsTo(() => User, 'candidateId')
  candidate: User;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}
