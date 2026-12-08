import { Module } from '@nestjs/common';
import { DatabaseModule } from '@Providers/database/database.module';
import { ProjectQuestionnaireService } from './project-questionnaire.service';
import { ProjectQuestionnaireController } from './project-questionnaire.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [ProjectQuestionnaireController],
  providers: [ProjectQuestionnaireService],
})
export class ProjectQuestionnaireModule {}
