import { Module } from '@nestjs/common';
import { CustomerService } from './customer.service';
import { CustomerController } from './customer.controller';
import { CustomerRepository } from './customer.repository';
import { CustomerMergeService } from './customer-merge.service';
import { DatabaseModule } from '@Providers/database/database.module';
import { CustomerOwnContactService } from './customer-own-contact.service';
import { CustomerProjectLinkService } from './customer-project-link.service';
import { ActivityLogModule } from '@Modules/activity-log/activity-log.module';

@Module({
  imports: [DatabaseModule, ActivityLogModule],
  controllers: [CustomerController],
  providers: [
    CustomerService,
    CustomerRepository,
    CustomerMergeService,
    CustomerProjectLinkService,
    CustomerOwnContactService,
  ],
  exports: [CustomerService],
})
export class CustomerModule {}
