import { Module } from '@nestjs/common';
import { CustomerContactService } from './customer-contact.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { CustomerContactRepository } from './customer-contact.repository';
import { ContactDirectoryController } from './contact-directory.controller';
import { CustomerContactMergeService } from './customer-contact-merge.service';
import { ContactDirectoryPageRepository } from './contact-directory-page.repository';

@Module({
  imports: [DatabaseModule],
  providers: [
    CustomerContactService,
    CustomerContactMergeService,
    CustomerContactRepository,
    ContactDirectoryPageRepository,
  ],
  controllers: [ContactDirectoryController],
  exports: [CustomerContactService],
})
export class CustomerContactModule {}
