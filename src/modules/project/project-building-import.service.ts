import {
  USER_ROLES,
  PROJECT_MEMBER_ROLES,
  ProjectMemberRoleType,
} from '@Constants/user-role.constant';

import {
  BUILDING_IMPORT,
  BUILDING_IMPORT_STATUS,
} from './constants/building-import.constant';

import {
  IBuildingImportResult,
  IBuildingImportRowResult,
} from './interfaces/building-import.interface';

import {
  readBuildingWorkbook,
  IBuildingWorkbookRow,
  createBuildingTemplate,
} from './utilities/building-import-workbook.utility';

import { ProjectService } from './project.service';
import { TypedLogger } from '@Logger/logger.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { IUser } from '@Modules/user/interfaces/user.interface';
import { FIELD_LENGTHS } from '@Constants/field-length.constant';
import { BadRequestException, Injectable } from '@nestjs/common';
import { AddressService } from '@Modules/address/address.service';
import { CustomerService } from '@Modules/customer/customer.service';
import { isValidIsraeliCompanyNumber } from '@Utilities/israeli-id.utility';
import { CreateCustomerDto } from '@Modules/customer/dto/create-customer.dto';
import { ProjectTypeService } from '@Modules/project-type/project-type.service';
import { CLIENT_KINDS } from '@Modules/customer/constants/client-kind.constant';
import { IProjectType } from '@Modules/project-type/interfaces/project-type.interface';

interface IRowPlan {
  name: string;
  taxId: string;
  placeId: string;
  address: string;
  customerName: string;
  notes: string | null;
  customerIsNew: boolean;
  projectType: IProjectType;
  existingCustomerId: string | null;
}

const COLUMN = BUILDING_IMPORT.COLUMNS;

@Injectable()
export class ProjectBuildingImportService {
  private readonly logger = new TypedLogger(ProjectBuildingImportService.name);

  constructor(
    private readonly projects: ProjectService,
    private readonly customers: CustomerService,
    private readonly projectTypes: ProjectTypeService,
    private readonly addresses: AddressService,
  ) {}

  template(): Promise<Buffer> {
    return createBuildingTemplate();
  }

  async import(
    file: Express.Multer.File | null,
    creator: IUser,
    dryRun: boolean,
  ): Promise<IBuildingImportResult> {
    if (!file) {
      throw new BadRequestException('An XLSX file is required');
    }
    const rows = await readBuildingWorkbook(file);
    const role = this.resolveMemberRole(creator);
    const types = (await this.projectTypes.getAll()).filter(
      (type) => type.canHaveApartments,
    );
    const seenNames = new Set<string>();
    const seenTaxIds = new Set<string>();
    const createdCustomers = new Map<string, string>();
    const results: IBuildingImportRowResult[] = [];

    for (const row of rows) {
      const outcome = await this.plan(row, types, seenNames, seenTaxIds, role);
      if (typeof outcome === 'string') {
        results.push(this.result(row, null, outcome, null, false));
        continue;
      }
      if (dryRun) {
        results.push(
          this.result(
            row,
            outcome,
            null,
            null,
            false,
            BUILDING_IMPORT_STATUS.READY,
          ),
        );
        continue;
      }
      try {
        const projectId = await this.commit(
          outcome,
          creator,
          role as ProjectMemberRoleType,
          createdCustomers,
        );
        results.push(
          this.result(
            row,
            outcome,
            null,
            projectId,
            false,
            BUILDING_IMPORT_STATUS.CREATED,
          ),
        );
      } catch (error) {
        this.logger.warn({ message: 'Building import row failed', error });
        results.push(
          this.result(row, outcome, this.describe(error), null, false),
        );
      }
    }

    const count = (status: string): number =>
      results.filter((entry) => entry.status === status).length;
    return {
      dryRun,
      total: results.length,
      ready: count(BUILDING_IMPORT_STATUS.READY),
      created: count(BUILDING_IMPORT_STATUS.CREATED),
      failed: count(BUILDING_IMPORT_STATUS.ERROR),
      rows: results,
    };
  }

  private resolveMemberRole(creator: IUser): ProjectMemberRoleType | null {
    const held = creator.assignedRoles ?? [creator.role];
    return (
      [USER_ROLES.PROJECT_MANAGER, USER_ROLES.SECRETARY, USER_ROLES.INSTALLER]
        .filter((role) => PROJECT_MEMBER_ROLES.includes(role))
        .find((role) => held.includes(role)) ?? null
    );
  }

  private async plan(
    row: IBuildingWorkbookRow,
    types: IProjectType[],
    seenNames: Set<string>,
    seenTaxIds: Set<string>,
    role: ProjectMemberRoleType | null,
  ): Promise<IRowPlan | string> {
    const [name, kind, customerName, taxId, addressText, notes] = row.cells;
    const errors: string[] = [];
    if (!role) {
      return 'למשתמש המייבא אין תפקיד שניתן לשבץ לבניין (מנהל פרויקט / מזכירות / מתקין)';
    }
    if (name === '') {
      errors.push('שם הבניין חסר');
    } else if (name.length > FIELD_LENGTHS.PROJECT_NAME) {
      errors.push('שם הבניין ארוך מהמותר');
    } else if (seenNames.has(name.toLowerCase())) {
      errors.push('שם הבניין מופיע כבר בשורה קודמת בקובץ');
    } else if (!(await this.projects.isNameAvailable(name, null))) {
      errors.push('פרויקט בשם זה כבר קיים');
    }
    const projectType = types.find(
      (type) => type.name.trim().toLowerCase() === kind.toLowerCase(),
    );
    if (!projectType) {
      errors.push(
        `סוג פרויקט "${kind}" אינו סוג בניין מוכר (${types.map((type) => type.name).join(', ')})`,
      );
    }
    if (customerName === '') {
      errors.push('שם הלקוח חסר');
    }
    if (!isValidIsraeliCompanyNumber(taxId)) {
      errors.push('ח.פ. חייב להיות 9 ספרות תקינות');
    }
    if (addressText === '') {
      errors.push('כתובת חסרה');
    }
    if (errors.length > 0 || !projectType) {
      return errors.join('; ');
    }

    const place = await this.resolveAddress(addressText);
    if (typeof place === 'string') {
      return place;
    }
    const existing = await this.customers.findByTaxId(taxId);
    seenNames.add(name.toLowerCase());
    const customerIsNew = !existing && !seenTaxIds.has(taxId);
    seenTaxIds.add(taxId);
    return {
      name,
      projectType,
      customerName: existing?.name ?? customerName,
      taxId,
      notes: notes === '' ? null : notes,
      placeId: place.placeId,
      address: place.formattedAddress,
      existingCustomerId: existing?.id ?? null,
      customerIsNew,
    };
  }

  private async resolveAddress(
    text: string,
  ): Promise<{ placeId: string; formattedAddress: string } | string> {
    try {
      const [first] = await this.addresses.getSuggestions({
        input: text,
        sessionToken: null,
      });
      if (!first) {
        return `הכתובת "${text}" לא נמצאה ב-Google`;
      }
      const verified = await this.addresses.getVerifiedAddress({
        placeId: first.placeId,
        sessionToken: null,
      });
      return {
        placeId: verified.placeId,
        formattedAddress: verified.formattedAddress,
      };
    } catch (error) {
      return `אימות הכתובת "${text}" נכשל: ${this.describe(error)}`;
    }
  }

  private async commit(
    plan: IRowPlan,
    creator: IUser,
    role: ProjectMemberRoleType,
    createdCustomers: Map<string, string>,
  ): Promise<string> {
    let customerId =
      plan.existingCustomerId ?? createdCustomers.get(plan.taxId);
    if (!customerId) {
      const customer = await this.customers.create(
        Object.assign(new CreateCustomerDto(), {
          name: plan.customerName,
          taxId: plan.taxId,
          address: plan.address,
          customerType: plan.projectType.detailFieldSet,
          clientKind: CLIENT_KINDS.DEVELOPER,
        }),
        creator.id,
      );
      customerId = customer.id;
      createdCustomers.set(plan.taxId, customerId);
    }
    const created = await this.projects.create(
      Object.assign(new CreateProjectDto(), {
        name: plan.name,
        projectTypeId: plan.projectType.id,
        customerId,
        notes: plan.notes,
        addressPlaceId: plan.placeId,
        customerName: plan.customerName,
        customerCompanyNumber: plan.taxId,
        members: [{ userId: creator.id, role }],
      }),
      creator,
    );
    return created.id;
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : 'שגיאה לא צפויה';
  }

  private result(
    row: IBuildingWorkbookRow,
    plan: IRowPlan | null,
    reason: string | null,
    projectId: string | null,
    customerIsNew: boolean,
    status: IBuildingImportRowResult['status'] = BUILDING_IMPORT_STATUS.ERROR,
  ): IBuildingImportRowResult {
    return {
      rowNumber: row.rowNumber,
      status,
      name: row.cells[COLUMN.NAME],
      customerName: plan?.customerName ?? row.cells[COLUMN.CUSTOMER],
      customerIsNew: plan?.customerIsNew ?? customerIsNew,
      address: plan?.address ?? null,
      projectId,
      reason,
    };
  }
}
