import { Global, Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { UserProfile } from 'src/user-profiles/models';
import { User } from 'src/users/models';
import { ZoneReferent } from './models';
import { ZoneReferentsController } from './zone-referents.controller';
import { ZoneReferentsRegistry } from './zone-referents.registry';
import { ZoneReferentsService } from './zone-referents.service';

/**
 * Zone referents chosen by the admins (capability
 * `zone-referents-administration`). Global: the registry must be loaded in
 * every process that serves `User.staffContact`, and the users and cron
 * modules check the referent accounts before removing one.
 */
@Global()
@Module({
  imports: [SequelizeModule.forFeature([ZoneReferent, User, UserProfile])],
  controllers: [ZoneReferentsController],
  providers: [ZoneReferentsRegistry, ZoneReferentsService],
  exports: [ZoneReferentsRegistry, ZoneReferentsService],
})
export class ZoneReferentsModule {}
