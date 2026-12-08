import { Module } from '@nestjs/common';
import { DatabaseModule } from '@Providers/database/database.module';
import { ProjectExecutionService } from './project-execution.service';
import { ProjectExecutionController } from './project-execution.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [ProjectExecutionController],
  providers: [ProjectExecutionService],
})
export class ProjectExecutionModule {}
