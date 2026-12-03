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

import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { CustomerContactService } from './customer-contact.service';
import type { IUser } from '@Modules/user/interfaces/user.interface';
import { ContactDirectoryPageDto } from './dto/contact-directory-page.dto';
import { ICustomerContact } from './interfaces/customer-contact.interface';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { AuthenticatedUser } from '@Decorators/authenticated-user.decorator';
import { CreateCustomerContactDto } from './dto/create-customer-contact.dto';
import { UpdateCustomerContactDto } from './dto/update-customer-contact.dto';
import { RequirePermissions } from '@Decorators/require-permissions.decorator';
import { ContactDirectoryPageRepository } from './contact-directory-page.repository';

@ApiTags('contact-directory')
@ApiBearerAuth()
@Controller('contact-directory')
export class ContactDirectoryController {
  constructor(
    private readonly contacts: CustomerContactService,
    private readonly directory: ContactDirectoryPageRepository,
  ) {}

  @Get('page')
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  page(
    @Query() input: ContactDirectoryPageDto,
    @AuthenticatedUser() user: IAuthorizedUser,
  ) {
    return this.directory.page(
      input,
      hasPermission(user, PERMISSIONS.CUSTOMERS_READ),
    );
  }

  @Get()
  @RequirePermissions(PERMISSIONS.PROJECTS_READ)
  search(@Query('search') search = ''): Promise<ICustomerContact[]> {
    return this.contacts.searchDirectory(search);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PROJECTS_UPDATE)
  create(
    @Body() input: CreateCustomerContactDto,
    @AuthenticatedUser() user: IUser,
  ): Promise<ICustomerContact> {
    return this.contacts.createDirectory(input, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(
    PERMISSIONS.PROJECTS_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_DELETE,
  )
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.contacts.archiveDirectory(id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CUSTOMERS_UPDATE)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() changes: UpdateCustomerContactDto,
  ): Promise<ICustomerContact> {
    return this.contacts.updateDirectory(id, changes);
  }
}
