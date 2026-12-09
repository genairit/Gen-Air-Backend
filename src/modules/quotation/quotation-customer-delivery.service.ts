import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import isEmail from 'validator/lib/isEmail';
import type { Transaction } from 'sequelize';
import { createHash, randomUUID } from 'node:crypto';
import { UnitStatusSyncService } from './unit-status-sync.service';
import { AppSettingService } from '@Modules/app-setting/app-setting.service';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';
import { renderQuotationMail } from './utilities/quotation-mail-template.utility';
import { GoogleDriveService } from '@Providers/google-drive/google-drive.service';
import { PublicationRepository } from '@Modules/quotation-publication/publication.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { QuotationEmailTransport } from '@Modules/quotation-execution-email/quotation-email-transport.service';
import { publicationQuotationLockKey } from '@Modules/quotation-publication/utilities/publication-lock.utility';

export interface Delivery {
  sentAt: Date;
  sentBy: string;
  followUpAt: Date;
  recipient: string;
  sourceVersion: number;
  acceptedAt: Date | null;
  acceptedBy: string | null;
}

interface PublishedRevision {
  hash: string;
  total: string;
  number: string;
  fileId: string;
  isOrder: boolean;
  filename: string;
  pdf: Buffer | null;
  operationId: string;
  customerName: string;
  revisionId: string | null;
  projectName: string | null;
}

export interface ICustomerDeliveryRecipient {
  name: string;
  email: string;
  isCustomer: boolean;
}

const deliveryColumns =
  'source_version AS "sourceVersion",recipient,sent_at AS "sentAt",sent_by AS "sentBy",follow_up_at AS "followUpAt",accepted_at AS "acceptedAt",accepted_by AS "acceptedBy"';

@Injectable()
export class QuotationCustomerDeliveryService {
  constructor(
    private readonly records: PublicationRepository,
    private readonly transactions: DatabaseTransactionService,
    private readonly drive: GoogleDriveService,
    private readonly transport: QuotationEmailTransport,
    private readonly unitStatus: UnitStatusSyncService,
    private readonly settings: AppSettingService,
  ) {}

  async recipients(id: string, transaction?: Transaction) {
    const contacts = await this.records.select<ICustomerDeliveryRecipient>(
      `WITH quotation AS (
         SELECT q.customer_id, qp.project_id
         FROM quotations q
         LEFT JOIN quotation_projects qp ON qp.quotation_id = q.id AND qp.is_primary
         WHERE q.id = $id AND q.deleted_at IS NULL
       ), contacts AS (
         SELECT cc.name, cc.email, true AS "isCustomer"
         FROM quotation q
         JOIN customers c ON c.id = q.customer_id AND c.deleted_at IS NULL
         JOIN customer_contacts cc ON cc.id = c.primary_contact_id AND cc.deleted_at IS NULL
         UNION ALL
         SELECT cc.name, cc.email, false AS "isCustomer"
         FROM quotation q
         JOIN project_contact_links pc ON pc.project_id = q.project_id
         JOIN customer_contacts cc ON cc.id = pc.contact_id AND cc.deleted_at IS NULL
       )
       SELECT name, lower(btrim(email)) AS email, "isCustomer"
       FROM contacts WHERE email IS NOT NULL
       ORDER BY "isCustomer" DESC, name, email`,
      { id },
      transaction,
    );
    const uniqueEmails = new Set<string>();
    return contacts.filter(({ email }) => {
      if (!isEmail(email) || uniqueEmails.has(email)) return false;
      uniqueEmails.add(email);
      return true;
    });
  }

  history(id: string, transaction?: Transaction): Promise<Delivery[]> {
    return this.records.select<Delivery>(
      `SELECT ${deliveryColumns} FROM quotation_customer_deliveries WHERE quotation_id=$id ORDER BY source_version DESC`,
      { id },
      transaction,
    );
  }

  outstanding(id: string, transaction?: Transaction) {
    return this.records.select<{
      sourceVersion: number;
      recipient: string;
      requestId: string;
    }>(
      `SELECT a.source_version AS "sourceVersion",a.request_id AS "requestId",a.recipient FROM quotation_customer_mail_attempts a LEFT JOIN quotation_customer_deliveries d USING(quotation_id,source_version) WHERE a.quotation_id=$id AND d.quotation_id IS NULL AND a.nondelivery_verified_at IS NULL`,
      { id },
      transaction,
    );
  }

  async verifyNondelivery(
    id: string,
    version: number,
    requestId: string,
    actorId: string,
  ) {
    return this.transactions.run(async (transaction) => {
      await this.lockApproved(id, version, transaction);
      const [attempt] = await this.records.select<{ requestId: string }>(
        `
        UPDATE quotation_customer_mail_attempts a SET nondelivery_verified_at=COALESCE(nondelivery_verified_at,now()),nondelivery_verified_by=COALESCE(nondelivery_verified_by,$actorId)
        WHERE quotation_id=$id AND source_version=$version AND request_id=$requestId
        AND NOT EXISTS (SELECT 1 FROM quotation_customer_deliveries d WHERE d.quotation_id=a.quotation_id AND d.source_version=a.source_version)
        RETURNING request_id AS "requestId"`,
        { id, version, requestId, actorId },
        transaction,
      );
      if (!attempt)
        throw new ConflictException('מצב המשלוח השתנה. יש לרענן את הרשומה');
      return this.outstanding(id, transaction);
    });
  }
  private async lockApproved(
    id: string,
    version: number,
    transaction: Transaction,
  ) {
    await this.transactions.lockKey(
      publicationQuotationLockKey(id),
      transaction,
    );
    const [row] = await this.records.select<{
      version: number;
      status: string;
    }>(
      'SELECT version,status FROM quotations WHERE id=$id AND deleted_at IS NULL',
      { id },
      transaction,
    );
    if (!row) throw new NotFoundException('הצעת המחיר לא נמצאה');
    if (row.version !== version || row.status !== 'approved') {
      throw new ConflictException(
        'גרסת ההצעה השתנתה או טרם אושרה. יש לרענן את התיק',
      );
    }
  }

  private async published(
    id: string,
    version: number,
    transaction: Transaction,
  ) {
    const [revision] = await this.records.select<PublishedRevision>(
      `SELECT o.id AS "operationId", c.file_id AS "fileId",o.snapshot->>'filename' AS filename,o.snapshot#>>'{document,number}' AS number,o.snapshot#>>'{document,totals,total}' AS total,o.kind='order' AS "isOrder",o.snapshot#>>'{namingInputs,projectName}' AS "projectName",o.snapshot#>>'{document,recipient,name}' AS "customerName",o.revision_id AS "revisionId",o.hash,o.pdf FROM quotation_publication_cycles c JOIN quotation_publication_operations o ON o.cycle_id=c.id AND o.generation=c.generation WHERE c.quotation_id=$id AND NOT c.terminal AND c.state='published' AND o.state='published' AND o.source_version=$version AND o.kind IN ('quotation','order') AND o.hash=c.actual_hash AND c.file_id IS NOT NULL`,
      { id, version },
      transaction,
    );
    if (!revision)
      throw new ConflictException(
        'נדרש PDF של גרסת ההצעה המאושרת ב-Drive לפני שליחה',
      );
    return revision;
  }

  private async verifiedBytes(revision: PublishedRevision): Promise<Buffer> {
    const pdf =
      revision.pdf ??
      (revision.revisionId
        ? await this.drive.downloadPublishedRevision(
            revision.fileId,
            revision.revisionId,
          )
        : null);
    if (
      !pdf ||
      createHash('sha256').update(pdf).digest('hex') !== revision.hash
    )
      throw new ConflictException('לא ניתן לאמת את גרסת ה-PDF השמורה');
    return pdf;
  }

  async download(
    id: string,
    version: number,
  ): Promise<{ filename: string; pdf: Buffer }> {
    const revision = await this.transactions.readSnapshot(
      async (transaction) => {
        const [saved] = await this.records.select<PublishedRevision>(
          `
        SELECT o.id AS "operationId",c.file_id AS "fileId",o.snapshot->>'filename' AS filename,o.revision_id AS "revisionId",o.hash,o.pdf
        FROM quotation_customer_deliveries d JOIN quotation_publication_operations o ON o.id=d.publication_operation_id
        JOIN quotation_publication_cycles c ON c.id=o.cycle_id
        JOIN quotations q ON q.id=d.quotation_id AND q.deleted_at IS NULL
        WHERE d.quotation_id=$id AND d.source_version=$version`,
          { id, version },
          transaction,
        );
        if (saved) return saved;
        const [approved] = await this.records.select<{ id: string }>(
          "SELECT id FROM quotations WHERE id=$id AND version=$version AND status='approved' AND deleted_at IS NULL",
          { id, version },
          transaction,
        );
        if (!approved)
          throw new ConflictException('גרסת הצעת המחיר אינה זמינה לשליחה');
        return this.published(id, version, transaction);
      },
    );
    return {
      filename: revision.filename,
      pdf: await this.verifiedBytes(revision),
    };
  }

  private async insert(
    id: string,
    version: number,
    operationId: string,
    recipient: string,
    actorId: string,
    transaction: Transaction,
  ) {
    await this.records.execute(
      'INSERT INTO quotation_customer_deliveries(quotation_id,source_version,publication_operation_id,recipient,sent_by) VALUES($id,$version,$operationId,$recipient,$actorId)',
      { id, version, operationId, recipient, actorId },
      transaction,
    );
    await this.unitStatus.sync(id, 'sent', actorId, transaction);
  }

  private async alreadySent(
    id: string,
    version: number,
    recipient: string,
    transaction: Transaction,
  ) {
    const saved = (await this.history(id, transaction)).find(
      (row) => row.sourceVersion === version,
    );
    if (saved && saved.recipient !== recipient)
      throw new ConflictException('כבר תועדה שליחה לנמען אחר');
    return Boolean(saved);
  }

  async record(
    id: string,
    version: number,
    recipient: string,
    actorId: string,
  ) {
    return this.transactions.run(async (transaction) => {
      await this.lockApproved(id, version, transaction);
      if (!(await this.alreadySent(id, version, recipient, transaction))) {
        const uncertain = (await this.outstanding(id, transaction)).find(
          (row) => row.sourceVersion === version,
        );
        if (uncertain && uncertain.recipient !== recipient)
          throw new ConflictException('יש לאמת מסירה לנמען המקורי');
        const revision = await this.published(id, version, transaction);
        await this.insert(
          id,
          version,
          revision.operationId,
          recipient,
          actorId,
          transaction,
        );
      }
      return this.history(id, transaction);
    });
  }

  async reschedule(id: string, version: number, date: string) {
    return this.transactions.run(async (transaction) => {
      await this.lockApproved(id, version, transaction);
      const [updated] = await this.records.select<{ sourceVersion: number }>(
        "UPDATE quotation_customer_deliveries SET follow_up_at=($date::date + time '09:00') AT TIME ZONE 'Asia/Jerusalem' WHERE quotation_id=$id AND source_version=$version AND accepted_at IS NULL RETURNING source_version AS \"sourceVersion\"",
        { id, version, date },
        transaction,
      );
      if (!updated)
        throw new ConflictException('אפשר לעדכן מעקב רק להצעה הממתינה לתשובה');
      return this.history(id, transaction);
    });
  }

  async accept(id: string, version: number, actorId: string) {
    return this.transactions.run(async (transaction) => {
      await this.lockApproved(id, version, transaction);
      const delivery = (await this.history(id, transaction)).find(
        (row) => row.sourceVersion === version,
      );
      if (!delivery)
        throw new ConflictException('ניתן לאשר רק גרסה שנשלחה ללקוח');
      if (!delivery.acceptedAt)
        await this.records.execute(
          'UPDATE quotation_customer_deliveries SET accepted_at=now(),accepted_by=$actorId WHERE quotation_id=$id AND source_version=$version',
          { id, version, actorId },
          transaction,
        );
      if (!delivery.acceptedAt)
        await this.unitStatus.sync(id, 'accepted', actorId, transaction);
      return this.history(id, transaction);
    });
  }

  async send(
    id: string,
    version: number,
    selection: string | string[],
    actor: IAuthorizedUser,
    carbonCopy: string[] = [],
  ) {
    if ((await this.settings.getByKey('mailEnabled'))?.value === false) {
      throw new ConflictException(
        'שליחת מיילים כבויה בהגדרות – לא ניתן לשלוח את ההצעה',
      );
    }
    const requested = Array.isArray(selection) ? selection : [selection];
    const recipients = [
      ...new Set(requested.map((email) => email.trim().toLowerCase())),
    ].sort();
    const copies = [
      ...new Set(carbonCopy.map((email) => email.trim().toLowerCase())),
    ]
      .filter((email) => !recipients.includes(email))
      .sort();
    const recipient = recipients.join(', ');
    const requestId = randomUUID();
    const prepared = await this.transactions.run(async (transaction) => {
      await this.lockApproved(id, version, transaction);
      if (await this.alreadySent(id, version, recipient, transaction))
        return null;
      if (
        (await this.outstanding(id, transaction)).some(
          (row) => row.sourceVersion === version,
        )
      ) {
        throw new ConflictException(
          'כבר החל ניסיון שליחה. יש לבדוק מסירה לפני תיעוד ידני',
        );
      }
      if (Array.isArray(selection)) {
        const allowed = new Set(
          (await this.recipients(id, transaction)).map(({ email }) => email),
        );
        if (recipients.some((email) => !allowed.has(email))) {
          throw new BadRequestException(
            'רשימת אנשי הקשר השתנתה. יש לבחור נמענים מחדש',
          );
        }
      }
      this.transport.assertReady([...recipients, ...copies]);
      const revision = await this.published(id, version, transaction);
      const [pdf, logo] = await Promise.all([
        this.verifiedBytes(revision),
        this.transport.loadLogo(),
      ]);
      await this.records.execute(
        'INSERT INTO quotation_customer_mail_attempts(quotation_id,source_version,request_id,recipient) VALUES($id,$version,$requestId,$recipient)',
        { id, version, requestId, recipient },
        transaction,
      );
      const templates = (await this.settings.getByKey('mailTemplates'))?.value;
      return { revision, pdf, logo, templates };
    });
    if (!prepared) return this.history(id);
    return this.transactions.run(async (transaction) => {
      await this.lockApproved(id, version, transaction);
      if (await this.alreadySent(id, version, recipient, transaction))
        return this.history(id, transaction);
      const active = (await this.outstanding(id, transaction)).some(
        (row) => row.requestId === requestId,
      );
      if (!active)
        throw new ConflictException(
          'ניסיון השליחה הסתיים. יש לרענן את מצב המסירה',
        );
      try {
        await this.transport.send({
          requestId,
          purpose: 'customer-quotation',
          to: recipients,
          ...renderQuotationMail(
            prepared.templates,
            {
              לקוח: prepared.revision.customerName ?? '',
              מספר: prepared.revision.number ?? '',
              פרויקט: prepared.revision.projectName ?? '',
              סכום: prepared.revision.total
                ? `₪${Number(prepared.revision.total).toLocaleString('he-IL')}`
                : '',
              חתימה: `${actor.firstName} ${actor.lastName}`.trim(),
            },
            prepared.revision.isOrder,
          ),
          ...(copies.length > 0 ? { cc: copies } : {}),
          replyTo: actor.email,
          logo: prepared.logo,
          attachments: [
            {
              filename: prepared.revision.filename,
              content: prepared.pdf,
              contentType: 'application/pdf',
            },
          ],
        });
      } catch {
        throw new ConflictException(
          'המסירה לא אומתה. יש לבדוק את המסירה לפני תיעוד ידני',
        );
      }
      await this.insert(
        id,
        version,
        prepared.revision.operationId,
        recipient,
        actor.id,
        transaction,
      );
      return this.history(id, transaction);
    });
  }
}
