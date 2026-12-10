import {
  CREDIT_SKU,
  QUOTATION_KIND,
  QUOTATION_STATUS,
} from './constants/quotation.constant';

import {
  PAYMENT_TERM_LABELS,
  QUOTATION_PDF_SYSTEM_LABELS,
} from './constants/quotation-pdf.constant';

import type {
  IQuotationPdfLine,
  IQuotationPdfSection,
} from './interfaces/quotation-pdf.interface';

import {
  quotationFilename,
  quotationFilenameInputs,
} from './utilities/quotation-filename.utility';

import {
  isStandardCredit,
  quotationLineUnitPrice,
} from './utilities/quotation-line-price.utility';

import {
  quotationUnitLine,
  quotationCancelReason,
  quotationContactLines,
} from './utilities/quotation-document-party.utility';

import { Transaction } from 'sequelize';
import { Injectable } from '@nestjs/common';
import { UserService } from '@Modules/user/user.service';
import defaultTerms from './constants/quotation-pdf-terms.json';
import { ProjectService } from '@Modules/project/project.service';
import { CustomerService } from '@Modules/customer/customer.service';
import { termsFromSettings } from './utilities/quotation-terms.utility';
import { isOptionLine } from './utilities/quotation-option-line.utility';
import { quotationView } from './utilities/quotation-calculation.utility';
import { salePaymentLines } from './utilities/quotation-sale-type.utility';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import { QUOTATION_FILENAME } from './constants/quotation-filename.constant';
import { QUOTATION_DECIMAL as Decimal } from './constants/quotation.constant';
import { UserProfileService } from '@Modules/user-profile/user-profile.service';
import { resolveQuotationCompany } from './utilities/quotation-company.utility';
import type { IQuotationDocument } from './interfaces/quotation-document.interface';
import { APP_SETTING_KEYS } from '@Modules/app-setting/constants/app-setting.constant';
import { PROJECT_DETAIL_FIELD_SETS } from '@Constants/project-detail-field-set.constant';
import { PUBLICATION_POLICY } from '@Modules/quotation-publication/constants/publication.constant';
import type { IPublicationSnapshot } from '@Modules/quotation-publication/interfaces/publication.interface';

const QUOTATION_VALID_DAYS = 30;
const STANDARD_CREDIT_LABEL = 'זיכוי מיזוג סטנדרט';

@Injectable()
export class QuotationPdfSnapshotService {
  constructor(
    private readonly customers: CustomerService,
    private readonly projects: ProjectService,
    private readonly users: UserService,
    private readonly profiles: UserProfileService,
    private readonly settings: AppSettingService,
  ) {}
  /** The sale type's own paragraph leads (prototype: it replaces the default first payment line), then custom terms. */
  private paymentLines(
    sale: string[],
    custom: string[],
    standard: string[],
  ): string[] {
    if (sale.length > 0) {
      return [...sale, ...custom, ...standard.slice(1)];
    }

    return custom.length > 0 ? [...custom, ...standard.slice(1)] : standard;
  }

  /** Quotes are valid for 30 days from their date (prototype default note "תוקף ההצעה 30 יום"). */
  private validUntil(date: string): string {
    const until = new Date(`${date}T00:00:00Z`);
    until.setUTCDate(until.getUTCDate() + QUOTATION_VALID_DAYS);

    return new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC' }).format(until);
  }

  private async context(
    quotation: IQuotationDocument,
    includeCustomerDetails: boolean,
    transaction?: Transaction,
  ) {
    const company = resolveQuotationCompany(
      (await this.settings.getByKey(APP_SETTING_KEYS.COMPANY))?.value,
    );
    const standardTerms = termsFromSettings(
      (await this.settings.getByKey(APP_SETTING_KEYS.QUOTE_TERMS))?.value,
      defaultTerms,
    );
    const [customer, project, salesAgent, issuerSignature] = await Promise.all([
      includeCustomerDetails
        ? this.customers.getById(quotation.customerId, transaction)
        : Promise.resolve(null),
      quotation.projectId
        ? this.projects.quotationSnapshot(quotation.projectId, transaction)
        : Promise.resolve(null),
      quotation.salesAgentId
        ? this.users.findByIdIncludingDeleted(
            quotation.salesAgentId,
            transaction,
          )
        : Promise.resolve(null),
      this.profiles.signatureOf(quotation.createdById),
    ]);
    const paymentTerms = [
      ...(quotation.paymentTerms
        ? [PAYMENT_TERM_LABELS[quotation.paymentTerms]]
        : []),
      ...(quotation.paymentTermsNote ? [quotation.paymentTermsNote] : []),
    ];

    const payload = {
      number: quotation.number,
      title:
        quotation.kind === QUOTATION_KIND.ORDER
          ? QUOTATION_FILENAME.TITLE.ORDER
          : QUOTATION_FILENAME.TITLE.QUOTATION,
      quotationDate: new Intl.DateTimeFormat('he-IL', {
        timeZone: 'UTC',
      }).format(new Date(`${quotation.date}T00:00:00Z`)),
      printDate: new Intl.DateTimeFormat('he-IL', {
        timeZone: 'Asia/Jerusalem',
      }).format(new Date()),
      issuerName: quotation.issuerName,
      ...(quotation.title?.trim() && { subtitle: quotation.title.trim() }),
      issuerSignature,
      company,
      recipient: {
        name: project?.customerName?.trim() || (customer?.name ?? ''),
        address: project?.customerAddress ?? customer?.address ?? null,
        city: project?.addressCity ?? null,
        email:
          project?.customerEmail ?? customer?.primaryContact?.email ?? null,
        phone:
          project?.customerPhone ?? customer?.primaryContact?.phone ?? null,
        customerNumber: customer?.priorityId ?? null,
        ...quotationContactLines(
          customer?.primaryContact,
          project?.customerName?.trim() || customer?.name || '',
        ),
      },
      project: {
        name: project?.name ?? null,
        address: project?.address ?? null,
        unit: quotationUnitLine(project),
      },
      ...(quotation.status === QUOTATION_STATUS.CANCELLED && {
        cancelled: { reason: quotationCancelReason(quotation) },
      }),
      metadata: {
        validUntil: this.validUntil(quotation.date),
        customerTaxId: customer?.taxId ?? null,
        customerTaxLabel:
          customer?.customerType === PROJECT_DETAIL_FIELD_SETS.PRIVATE_CLIENT
            ? 'מס׳ ת״ז:'
            : 'מס׳ חברה:',
        vatFileNumber: company.vatFileNumber,
        salesAgent: salesAgent
          ? `${salesAgent.firstName} ${salesAgent.lastName}`.trim()
          : null,
        revision: quotation.version,
      },
      ...(quotation.customerNote?.trim()
        ? { customerNote: quotation.customerNote.trim() }
        : {}),
      terms: {
        ...standardTerms,
        paymentStages: quotation.paymentSchedule.map(
          (stage): string => `${stage.percent}% — ${stage.text}`,
        ),
        payment: this.paymentLines(
          salePaymentLines(quotation.saleType ?? null),
          paymentTerms,
          standardTerms.payment,
        ),
      },
    };

    return { payload, project };
  }
  async preview(
    quotation: IQuotationDocument,
    includeCustomerDetails: boolean,
    projectId: string | null,
  ) {
    const { payload } = await this.context(
      { ...quotation, projectId },
      includeCustomerDetails,
    );
    return {
      ...payload,
      defaultPayment: defaultTerms.payment,
      paymentTermLabels: PAYMENT_TERM_LABELS,
      recipientContext: {
        customerId: quotation.customerId,
        projectId: quotation.projectId,
        salesAgentId: quotation.salesAgentId,
      },
    };
  }
  async capture(
    document: IQuotationDocument,
    transaction?: Transaction,
  ): Promise<IPublicationSnapshot> {
    const { payload, project } = await this.context(
      document,
      true,
      transaction,
    );
    const quotation = quotationView(document);
    const namingInputs = quotationFilenameInputs({
      quotationId: quotation.id,
      title: payload.title,
      number: quotation.number,
      customerName: payload.recipient.name,
      projectName: project?.name ?? null,
      buildingName: project?.parentProjectId
        ? (project.parentProject?.name ?? null)
        : null,
      apartmentNumber: project?.customerApartment ?? null,
      brands: quotation.brands,
    });
    return {
      document: {
        ...payload,
        sections: quotation.sections.map((section): IQuotationPdfSection => ({
          title:
            section.title.trim() ||
            (section.brand
              ? QUOTATION_PDF_SYSTEM_LABELS[section.systemType]
              : ''),
          floorId: section.floorId ?? null,
          floorName: section.floorName ?? null,
          brand: section.brand,
          lines: section.items.map((item): IQuotationPdfLine => {
            const unitPrice = quotationLineUnitPrice(
              item,
              quotation.developerPercent ?? '0',
            );

            return {
              sku: item.sku,
              unit: item.unit,
              quantity: item.quantity,
              description: isStandardCredit(item)
                ? `${STANDARD_CREDIT_LABEL} – ${item.description}`
                : item.description,
              unitPrice,
              totalPrice: new Decimal(item.quantity)
                .times(unitPrice)
                .toFixed(2),
              capacityBtu: item.capacityBtu,
              ...(isOptionLine(item.quantity, unitPrice) && {
                isOption: true,
              }),
              ...((item.sku === CREDIT_SKU || isStandardCredit(item)) && {
                isCredit: true,
              }),
            };
          }),
        })),
        totals: {
          subtotal: quotation.totals.subtotal,
          discount: quotation.totals.discount,
          pretax: quotation.totals.pretax,
          vatRate: quotation.vatRate,
          vat: quotation.totals.vat,
          total: quotation.totals.total,
        },
      },
      source: document,
      filename: quotationFilename(namingInputs),
      namingInputs: { ...namingInputs },
      filenamePolicy: PUBLICATION_POLICY.FILENAME,
      rendererVersion: PUBLICATION_POLICY.RENDERER,
    };
  }
}
