import { Module } from '@nestjs/common';
import { ProjectProgressService } from './project-progress.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { ProjectProgressController } from './project-progress.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [ProjectProgressController],
  providers: [ProjectProgressService],
})
export class ProjectProgressModule {}
