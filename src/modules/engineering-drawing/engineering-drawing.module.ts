import { Module } from '@nestjs/common';
import { DatabaseModule } from '@Providers/database/database.module';
import { EngineeringDrawingService } from './engineering-drawing.service';
import { EngineeringDrawingController } from './engineering-drawing.controller';
import { EngineeringDrawingRepository } from './engineering-drawing.repository';
import { ProjectDriveModule } from '@Modules/project-drive/project-drive.module';

@Module({
  imports: [DatabaseModule, ProjectDriveModule],
  controllers: [EngineeringDrawingController],
  providers: [EngineeringDrawingRepository, EngineeringDrawingService],
  exports: [EngineeringDrawingService],
})
export class EngineeringDrawingModule {}
