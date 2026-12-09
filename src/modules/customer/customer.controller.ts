import {
  Get,
  Post,
  Body,
  Param,
  Patch,
  Query,
  Delete,
  HttpCode,
  HttpStatus,
  Controller,
  ParseUUIDPipe,
} from '@nestjs/common';

import {
  CustomerMergeService,
  type ICustomerMergeResult,
} from './customer-merge.service';

import {
  ICustomer,
  TCustomerSyncStatusCounts,
} from './interfaces/customer.interface';

import {
  ACTIVITY_EVENT_TEXT,
  customerUpdatedText,
} from '@Modules/activity-log/constants/activity-event-text.constant';

import { CustomerService } from './customer.service';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { MergeCustomerDto } from './dto/merge-customer.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ICursorPage } from '@Interfaces/cursor-page.interface';
import { GetCustomersByFilterDto } from './dto/get-by-filter.dto';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import type { ILinkableProject } from './customer-project-link.service';
import type { ICustomerDuplicate } from './interfaces/customer.interface';
import { LinkCustomerProjectsDto } from './dto/link-customer-projects.dto';
import { CustomerProjectLinkService } from './customer-project-link.service';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { FindCustomerDuplicatesDto } from './dto/find-customer-duplicates.dto';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ActivityLogService } from '@Modules/activity-log/activity-log.service';
import { SetCustomerPrimaryContactDto } from './dto/set-customer-primary-contact.dto';
import { ActivityEntityType } from '@Modules/activity-log/constants/activity-log.constant';

@ApiTags('customer')
@ApiBearerAuth()
@Controller('customer')
export class CustomerController {
  constructor(
    private readonly customerService: CustomerService,
    private readonly projectLinks: CustomerProjectLinkService,
    private readonly merges: CustomerMergeService,
    private readonly activity: ActivityLogService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  getByFilter(
    @Query() filter: GetCustomersByFilterDto,
  ): Promise<ICursorPage<ICustomer>> {
    return this.customerService.getByFilter(filter);
  }

  @Get('sync-status-counts')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  getSyncStatusCounts(): Promise<TCustomerSyncStatusCounts> {
    return this.customerService.getSyncStatusCounts();
  }

  @Get('duplicates')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  findDuplicates(
    @Query() query: FindCustomerDuplicatesDto,
  ): Promise<ICustomerDuplicate[]> {
    return this.customerService.findDuplicates(query);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_READ)
  getById(@Param('id', ParseUUIDPipe) id: string): Promise<ICustomer> {
    return this.customerService.getById(id);
  }

  @Get(':id/linkable-projects')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  searchLinkableProjects(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('search') search = '',
  ): Promise<ILinkableProject[]> {
    return this.projectLinks.search(id, search);
  }

  @Post(':id/projects')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  linkProjects(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: LinkCustomerProjectsDto,
  ): Promise<void> {
    return this.projectLinks.link(id, input);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CUSTOMERS_CREATE)
  async create(
    @Body() customer: CreateCustomerDto,
    @AuthenticatedUser() user: IUser,
  ): Promise<ICustomer> {
    const created = await this.customerService.create(customer, user.id);
    await this.activity.recordEvent(
      ActivityEntityType.CUSTOMER,
      created.id,
      ACTIVITY_EVENT_TEXT.CUSTOMER_CREATED,
      user.id,
    );

    return created;
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_UPDATE)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() changes: UpdateCustomerDto,
    @AuthenticatedUser() user: IUser,
  ): Promise<ICustomer> {
    const updated = await this.customerService.update(id, changes);
    await this.activity.recordEvent(
      ActivityEntityType.CUSTOMER,
      id,
      customerUpdatedText(changes),
      user.id,
    );

    return updated;
  }

  @Patch(':id/primary-contact')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_UPDATE)
  setPrimaryContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SetCustomerPrimaryContactDto,
  ): Promise<ICustomer> {
    return this.customerService.setPrimaryContact(id, input.contactId);
  }

  @Post(':id/merge')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(
    PERMISSIONS.CUSTOMERS_UPDATE,
    PERMISSIONS.CUSTOMERS_DELETE,
  )
  merge(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: MergeCustomerDto,
  ): Promise<ICustomerMergeResult> {
    return this.merges.merge(id, input.duplicateId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(PERMISSIONS.CUSTOMERS_DELETE)
  delete(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.customerService.delete(id);
  }
}
