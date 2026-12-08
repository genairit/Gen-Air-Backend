import { Module } from '@nestjs/common';
import { NavCountsService } from './nav-counts.service';
import { NavCountsController } from './nav-counts.controller';
import { DatabaseModule } from '@Providers/database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [NavCountsController],
  providers: [NavCountsService],
})
export class NavCountsModule {}
