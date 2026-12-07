import { Module } from '@nestjs/common';
import { AppSettingService } from './app-setting.service';
import { AppSettingController } from './app-setting.controller';
import { AppSettingRepository } from './app-setting.repository';
import { DatabaseModule } from '@Providers/database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [AppSettingController],
  providers: [AppSettingService, AppSettingRepository],
  exports: [AppSettingService],
})
export class AppSettingModule {}
