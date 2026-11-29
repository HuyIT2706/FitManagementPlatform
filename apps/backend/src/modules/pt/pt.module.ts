import { Module } from '@nestjs/common';
import { PtController } from './pt.controller';
import { PtService } from './pt.service';
import { PtAssignmentService } from './services/pt-assignment.service';
import { PtInbodyService } from './services/pt-inbody.service';
import { PtRosterService } from './services/pt-roster.service';
import { PtScheduleService } from './services/pt-schedule.service';

@Module({
  controllers: [PtController],
  providers: [
    PtService,
    PtRosterService,
    PtScheduleService,
    PtAssignmentService,
    PtInbodyService,
  ],
  exports: [
    PtService,
    PtRosterService,
    PtScheduleService,
    PtAssignmentService,
    PtInbodyService,
  ],
})
export class PtModule {}
