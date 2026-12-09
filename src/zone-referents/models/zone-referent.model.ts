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
import { User } from 'src/users/models';
import { StaffContactGroup, ZoneName } from 'src/utils/types/zones.types';

/**
 * Referent of a zone for a staff contact group, chosen by an admin in the
 * back office (capability `zone-referents-administration`). At most one row
 * per zone and group (28 rows).
 */
@Table({ tableName: 'ZoneReferents' })
export class ZoneReferent extends Model {
  @IsUUID(4)
  @PrimaryKey
  @Default(DataType.UUIDV4)
  @Column
  id: string;

  @AllowNull(false)
  @Column(DataType.STRING)
  zone: ZoneName;

  @AllowNull(false)
  @Column(DataType.STRING)
  group: StaffContactGroup;

  @IsUUID(4)
  @ForeignKey(() => User)
  @AllowNull(false)
  @Column
  userId: string;

  @AllowNull(false)
  @Column
  contactEmail: string;

  @IsUUID(4)
  @ForeignKey(() => User)
  @AllowNull(true)
  @Column
  updatedById: string | null;

  @BelongsTo(() => User, 'userId')
  user: User;

  @BelongsTo(() => User, 'updatedById')
  updatedBy: User;

  @CreatedAt
  createdAt: Date;

  @UpdatedAt
  updatedAt: Date;
}
