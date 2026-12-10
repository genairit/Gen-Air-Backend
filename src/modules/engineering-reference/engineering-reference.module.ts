import { Module } from '@nestjs/common';
import { DatabaseModule } from '@Providers/database/database.module';
import { EngineeringReferenceService } from './engineering-reference.service';
import { EngineeringReferenceController } from './engineering-reference.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [EngineeringReferenceController],
  providers: [EngineeringReferenceService],
  exports: [EngineeringReferenceService],
})
export class EngineeringReferenceModule {}
