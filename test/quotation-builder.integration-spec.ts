import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { mock } from 'jest-mock-extended';
import { readFile } from 'node:fs/promises';
import { Sequelize } from 'sequelize-typescript';
import { UserService } from '@Modules/user/user.service';
import { setTimeout as wait } from 'node:timers/promises';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProjectService } from '@Modules/project/project.service';
import { ProviderNames } from '@Providers/database/provider-names';
import { CustomerService } from '@Modules/customer/customer.service';
import { authorizedUser } from '../src/testing/authorization.fixture';
import { UserRoleService } from '@Modules/user-role/user-role.service';
import { QuotationService } from '@Modules/quotation/quotation.service';
import { Quotation } from '@Modules/quotation/entities/quotation.entity';
import { QuotationRepository } from '@Modules/quotation/quotation.repository';
import type { SaveQuotationDto } from '@Modules/quotation/dto/save-quotation.dto';
import { QUOTATION_STATUS } from '@Modules/quotation/constants/quotation.constant';
import { QuotationItemService } from '@Modules/quotation-item/quotation-item.service';
import { CatalogueItemService } from '@Modules/catalogue-item/catalogue-item.service';
import { QuotationRuleService } from '@Modules/quotation-rule/quotation-rule.service';
import { QuotationItem } from '@Modules/quotation-item/entities/quotation-item.entity';
import { CatalogueItem } from '@Modules/catalogue-item/entities/catalogue-item.entity';
import { QuotationRule } from '@Modules/quotation-rule/entities/quotation-rule.entity';
import { PublicationService } from '@Modules/quotation-publication/publication.service';
import { QuotationSelectionService } from '@Modules/quotation/quotation-selection.service';
import { TaskQuotationLinksService } from '@Modules/quotation/task-quotation-links.service';
import { QuotationItemRepository } from '@Modules/quotation-item/quotation-item.repository';
import { CatalogueItemRepository } from '@Modules/catalogue-item/catalogue-item.repository';
import { QuotationRuleRepository } from '@Modules/quotation-rule/quotation-rule.repository';
import { DatabaseTransactionService } from '@Providers/database/database-transaction.service';
import { QuotationSectionService } from '@Modules/quotation-section/quotation-section.service';
import { QuotationProjectService } from '@Modules/quotation-project/quotation-project.service';
import { QuotationSection } from '@Modules/quotation-section/entities/quotation-section.entity';
import { QuotationProject } from '@Modules/quotation-project/entities/quotation-project.entity';
import type { IQuotationView } from '@Modules/quotation/interfaces/quotation-document.interface';
import { QuotationSectionRepository } from '@Modules/quotation-section/quotation-section.repository';
import { QuotationProjectRepository } from '@Modules/quotation-project/quotation-project.repository';
import { CatalogueItemUsageService } from '@Modules/catalogue-item-usage/catalogue-item-usage.service';
import { CatalogueItemUsage } from '@Modules/catalogue-item-usage/entities/catalogue-item-usage.entity';
import { CatalogueItemUsageRepository } from '@Modules/catalogue-item-usage/catalogue-item-usage.repository';
import { ProjectStageTransition } from '@Modules/project-stage-transition/entities/project-stage-transition.entity';

const actor = randomUUID(),
  otherActor = randomUUID(),
  customerId = randomUUID(),
  projectId = randomUUID();
const quotationActor = {
  ...authorizedUser([PERMISSIONS.QUOTATIONS_APPROVE]),
  id: actor,
};
const customer = { id: customerId, paymentTerms: 'prepaid' };
const databaseUrl = process.env.QUOTATION_TEST_DATABASE_URL;
if (!databaseUrl || !databaseUrl.includes('127.0.0.1')) {
  throw new Error('Disposable local QUOTATION_TEST_DATABASE_URL required');
}
const sequelize = new Sequelize(databaseUrl, {
  logging: false,
  define: { underscored: true, timestamps: true },
  models: [
    Quotation,
    QuotationSection,
    QuotationProject,
    QuotationItem,
    CatalogueItem,
    CatalogueItemUsage,
    QuotationRule,
  ],
});
const providers = [
  QuotationService,
  QuotationSelectionService,
  QuotationRepository,
  QuotationSectionService,
  QuotationSectionRepository,
  QuotationProjectService,
  QuotationProjectRepository,
  QuotationItemService,
  QuotationItemRepository,
  CatalogueItemService,
  CatalogueItemRepository,
  CatalogueItemUsageService,
  CatalogueItemUsageRepository,
  QuotationRuleService,
  QuotationRuleRepository,
  DatabaseTransactionService,
  {
    provide: TaskQuotationLinksService,
    useValue: mock<TaskQuotationLinksService>(),
  },
  { provide: PublicationService, useValue: mock<PublicationService>() },
  { provide: ProviderNames.SEQUELIZE, useValue: sequelize },
  { provide: UserService, useValue: {} },
  { provide: UserRoleService, useValue: {} },
  {
    provide: CustomerService,
    useValue: { getById: () => Promise.resolve(customer) },
  },
  {
    provide: ProjectService,
    useValue: {
      quotationContext: (id: string) => Promise.resolve({ id, customerId }),
    },
  },
];
const context = Test.createTestingModule({ providers });
const services: {
  quotation: QuotationService | null;
  catalogue: CatalogueItemService | null;
  sections: QuotationSectionService | null;
  usage: CatalogueItemUsageService | null;
} = { quotation: null, catalogue: null, sections: null, usage: null };
const quotationService = () => {
  if (!services.quotation) {
    throw new Error('Test context unavailable');
  }
  return services.quotation;
};
const catalogueService = () => {
  if (!services.catalogue) {
    throw new Error('Test context unavailable');
  }
  return services.catalogue;
};
const itemAttributes = (changes: Partial<CatalogueItem> = {}) => ({
  id: randomUUID(),
  sku: randomUUID(),
  description: 'ציוד בדיקה',
  unit: 'יח׳',
  price: '10.0050',
  capacityBtu: 24000,
  brand: 'אלקטרה',
  systemType: 'SINGLE',
  equipmentRole: 'unit',
  equipmentTypes: [],
  status: 'active',
  preference: '',
  includesRemote: false,
  includesThermostat: false,
  ...changes,
});
const payload = (quotation: IQuotationView): SaveQuotationDto => ({
  version: quotation.version,
  customerId: quotation.customerId,
  projectId: quotation.projectId!,
  date: quotation.date,
  brand: 'אלקטרה',
  paymentTerms: quotation.paymentTerms,
  paymentTermsNote: quotation.paymentTermsNote,
  paymentSchedule: quotation.paymentSchedule,
  discountPercent: quotation.discountPercent,
  targetPretaxAmount: quotation.targetPretaxAmount,
  internalNotes: quotation.internalNotes,
  sections: quotation.sections.map((section) => ({
    id: section.id,
    title: section.title,
    systemType: section.systemType,
    items: section.items.map((item) => ({
      id: item.id,
      catalogueItemId: item.catalogueItemId,
      parentItemId: item.parentItemId,
      description: item.description,
      quotedPrice: item.quotedPrice,
      quantity: item.quantity,
      location: item.location,
      circuit: item.circuit,
      requestedCapacityBtu: item.requestedCapacityBtu,
    })),
  })),
});
const withLine = async (
  changes: Partial<CatalogueItem> = {},
): Promise<{ quote: IQuotationView; catalogue: CatalogueItem }> => {
  const catalogue = await CatalogueItem.create(itemAttributes(changes));
  const quote = await quotationService().create(
    { customerId, projectId },
    quotationActor,
  );
  const input = payload(quote);
  input.sections = [
    {
      id: randomUUID(),
      title: 'קומה1',
      systemType: 'GEN',
      items: [
        {
          id: randomUUID(),
          catalogueItemId: catalogue.id,
          parentItemId: null,
          description: catalogue.description,
          quotedPrice: catalogue.price,
          quantity: '1',
          location: 'סלון',
          circuit: null,
          requestedCapacityBtu: null,
        },
      ],
    },
  ];
  return {
    quote: await quotationService().save(quote.id, input, quotationActor),
    catalogue,
  };
};
beforeAll(async () => {
  await sequelize.authenticate();
  await sequelize.query(
    `CREATE TYPE user_role AS ENUM('system_admin','engineer','engineering_lead');
     CREATE TABLE users(id uuid PRIMARY KEY,role user_role NOT NULL,first_name text,last_name text);
     CREATE TABLE task_status_transitions(
       id uuid PRIMARY KEY,
       changed_by_id uuid NOT NULL
     );
     CREATE TABLE customers(id uuid PRIMARY KEY,name text DEFAULT 'לקוח בדיקה');
     CREATE TABLE project_types(id uuid PRIMARY KEY,can_have_apartments boolean NOT NULL DEFAULT false, detail_field_set text);
     CREATE ROLE anon; CREATE ROLE authenticated;
     CREATE TABLE projects(id uuid PRIMARY KEY,name text DEFAULT 'פרויקט בדיקה',code text NOT NULL DEFAULT gen_random_uuid()::text,project_type_id uuid,parent_project_id uuid,customer_id uuid,customer_name text,customer_apartment text,customer_floor smallint,deleted_at timestamptz);
     CREATE TABLE permissions(key text PRIMARY KEY,feature text NOT NULL,action text NOT NULL,CONSTRAINT chk_permissions_key CHECK(key=feature||'.'||action),CONSTRAINT uq_permissions_feature_action UNIQUE(feature,action));
     CREATE TABLE role_permissions(role user_role,permission_key text,PRIMARY KEY(role,permission_key));
     CREATE TABLE project_stage_transitions(id uuid PRIMARY KEY,project_id uuid NOT NULL,from_stage_id uuid,to_stage_id uuid NOT NULL,changed_by_id uuid NOT NULL,changed_by_role user_role NOT NULL,note text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
     CREATE TABLE questionnaire_submissions(id uuid PRIMARY KEY,questionnaire_id uuid NOT NULL,request_id uuid NOT NULL,full_name text NOT NULL,role text NOT NULL,department text NOT NULL,answers jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
     INSERT INTO permissions VALUES('projects.read','projects','read');
     INSERT INTO role_permissions VALUES('system_admin','projects.read'),('engineer','projects.read');`,
  );
  await sequelize.query(
    `INSERT INTO users(id,role)
     VALUES($actor,'system_admin'),($otherActor,'engineer')`,
    { bind: { actor, otherActor } },
  );
  await sequelize.query('INSERT INTO customers(id) VALUES($customerId)', {
    bind: { customerId },
  });
  await sequelize.query(
    await readFile(
      join(
        process.cwd(),
        'migrations/2026-10-31-quotation-builder-catalogue.sql',
      ),
      'utf8',
    ),
  );
  const deleteGrant = await readFile(
    join(
      process.cwd(),
      'migrations/20261102080605_add_quotation_delete_permission.sql',
    ),
    'utf8',
  );
  await sequelize.query(deleteGrant);
  await sequelize.query(deleteGrant);
  await sequelize.query(
    await readFile(
      join(
        process.cwd(),
        'migrations/2026-11-08-remove-derived-and-append-only-columns.sql',
      ),
      'utf8',
    ),
  );
  for (const migration of [
    'migrations/20261113084752_remove_gen_air_questionnaire.sql',
    'migrations/2026-11-09-quotation-brand-tabs.sql',
    'migrations/2026-11-09-quotation-project-links.sql',
    'migrations/2026-11-10-quotation-cancellation.sql',
    'migrations/2026-11-10-add-quotation-sales-agent.sql',
    'migrations/2026-11-10-quotation-pdf-issuer.sql',
    'migrations/2026-11-17-quotation-rejection-history.sql',
    'migrations/2026-11-23-quotation-lifecycle-events.sql',
    'migrations/2026-11-28-quotation-section-floors.sql',
    'migrations/20261203141422_building_architect_quotation.sql',
    'migrations/20261203184000_architect_plan_analysis.sql',
    'migrations/20261203210000_commercial_architect_intake.sql',
  ]) {
    await sequelize.query(
      await readFile(join(process.cwd(), migration), 'utf8'),
    );
  }
  await sequelize.query(
    'INSERT INTO projects(id,customer_id) VALUES($projectId,$customerId)',
    {
      bind: { projectId, customerId },
    },
  );
  const module = await context.compile();
  services.quotation = module.get(QuotationService);
  services.catalogue = module.get(CatalogueItemService);
  services.sections = module.get(QuotationSectionService);
  services.usage = module.get(CatalogueItemUsageService);
}, 30000);
afterAll(async () => {
  await sequelize.close();
});

describe('Normalized append-only tables on real PostgreSQL', () => {
  test('models and inserts use created_at without updated_at', async () => {
    expect(
      Reflect.getMetadata(
        'sequelize:options',
        ProjectStageTransition.prototype,
      ),
    ).toMatchObject({ updatedAt: false });
    const stageId = randomUUID();
    const [stages] = await sequelize.query(
      `INSERT INTO project_stage_transitions
       (id,project_id,to_stage_id,changed_by_id,changed_by_role)
       VALUES (gen_random_uuid(),$projectId,$stageId,$actor,'engineer')
       RETURNING created_at`,
      { bind: { projectId: randomUUID(), stageId, actor } },
    );
    expect(stages).toHaveLength(1);
  });
});

describe('Quotation status counts on real PostgreSQL', () => {
  test('empty database returns numeric zeroes for every status', async () => {
    expect(await quotationService().statusCounts({}, actor)).toEqual({
      all: 0,
      draft: 0,
      review: 0,
      approved: 0,
      cancelled: 0,
    });
  });
  test('counts every status beyond the list page and excludes soft-deleted rows', async () => {
    const search = `counts-${randomUUID()}`;
    const fixtures = [
      { count: 12, status: QUOTATION_STATUS.DRAFT },
      { count: 8, status: QUOTATION_STATUS.REVIEW },
      { count: 4, status: QUOTATION_STATUS.APPROVED },
    ];
    const statuses = fixtures.flatMap(({ count, status }) =>
      Array.from({ length: count }, () => status),
    );
    for (const status of statuses) {
      const quote = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      );
      await Quotation.update(
        { brand: search, brands: [search], status },
        { where: { id: quote.id } },
      );
    }
    const deleted = await quotationService().create(
      { customerId, projectId },
      quotationActor,
    );
    await Quotation.update(
      { brand: search, brands: [search], status: QUOTATION_STATUS.APPROVED },
      { where: { id: deleted.id } },
    );
    await Quotation.destroy({ where: { id: deleted.id } });
    expect(await quotationService().statusCounts({ search }, actor)).toEqual({
      all: 24,
      draft: 12,
      review: 8,
      approved: 4,
      cancelled: 0,
    });
    const page = await quotationService().list(
      {
        search,
        batchSize: 2,
        status: QUOTATION_STATUS.DRAFT,
      },
      actor,
    );
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).not.toBeNull();
    expect(await quotationService().statusCounts({ search }, actor)).toEqual({
      all: 24,
      draft: 12,
      review: 8,
      approved: 4,
      cancelled: 0,
    });
  });
  test('search shares number, brand, customer and project matching with the list', async () => {
    const relatedCustomerId = randomUUID(),
      relatedProjectId = randomUUID();
    const customerName = `customer-${randomUUID()}`,
      projectName = `project-${randomUUID()}`;
    await sequelize.query('INSERT INTO customers(id,name) VALUES($id,$name)', {
      bind: { id: relatedCustomerId, name: customerName },
    });
    await sequelize.query('INSERT INTO projects(id,name) VALUES($id,$name)', {
      bind: { id: relatedProjectId, name: projectName },
    });
    const quote = await quotationService().create(
      { customerId, projectId },
      quotationActor,
    );
    const brand = `brand-${randomUUID()}`;
    await Quotation.update(
      { brand, brands: [brand], customerId: relatedCustomerId },
      { where: { id: quote.id } },
    );
    await QuotationProject.update(
      { projectId: relatedProjectId },
      { where: { quotationId: quote.id, isPrimary: true } },
    );
    for (const search of [
      quote.number,
      brand,
      customerName.toUpperCase(),
      projectName,
    ]) {
      expect(
        await quotationService().statusCounts(
          { search: `  ${search}  ` },
          actor,
        ),
      ).toEqual({
        all: 1,
        draft: 1,
        review: 0,
        approved: 0,
        cancelled: 0,
      });
      expect(
        (await quotationService().list({ search }, actor)).items.map(
          (item) => item.id,
        ),
      ).toEqual([quote.id]);
    }
  });
  test('search treats percent, underscore and backslash as literal characters', async () => {
    const prefix = randomUUID();
    const literal = `${prefix}%_\\suffix`;
    for (const brand of [
      literal,
      `${prefix}XYsuffix`,
      `${prefix}other_suffix`,
    ]) {
      const quote = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      );
      await Quotation.update(
        { brand, brands: [brand] },
        { where: { id: quote.id } },
      );
    }
    for (const search of [literal, `${prefix}%`, `${prefix}%_`]) {
      expect(await quotationService().statusCounts({ search }, actor)).toEqual({
        all: 1,
        draft: 1,
        review: 0,
        approved: 0,
        cancelled: 0,
      });
      expect(
        (await quotationService().list({ search }, actor)).items,
      ).toHaveLength(1);
    }
    expect(
      await quotationService().statusCounts({ search: randomUUID() }, actor),
    ).toEqual({
      all: 0,
      draft: 0,
      review: 0,
      approved: 0,
      cancelled: 0,
    });
  });
});

describe('Quotation aggregate on real PostgreSQL', () => {
  test('project-linked creation persists customer defaults and empty note', async () => {
    const quote = await quotationService().create(
      { customerId, projectId },
      quotationActor,
    );
    expect(quote).toMatchObject({
      customerId,
      projectId,
      paymentTerms: 'prepaid',
      paymentTermsNote: '',
      version: 1,
      status: 'draft',
    });
    customer.paymentTerms = 'other';
    expect((await quotationService().getById(quote.id)).paymentTerms).toBe(
      'prepaid',
    );
    customer.paymentTerms = 'prepaid';
  });
  test('concurrent creation allocates different numbers', async () => {
    const quotes = await Promise.all([
      quotationService().create({ customerId, projectId }, quotationActor),
      quotationService().create({ customerId, projectId }, quotationActor),
    ]);
    expect(new Set(quotes.map((quote) => quote.number)).size).toBe(2);
  });
  test('quoted values and repeated lines survive catalogue edits and reload', async () => {
    const { quote, catalogue } = await withLine();
    const input = payload(quote);
    const line = input.sections[0].items[0];
    input.sections[0].items.push({
      ...line,
      id: randomUUID(),
      location: 'מטבח',
    });
    const saved = await quotationService().save(
      quote.id,
      input,
      quotationActor,
    );
    await CatalogueItem.update(
      { price: '999', description: 'מחירון השתנה' },
      { where: { id: catalogue.id } },
    );
    const fetched = await quotationService().getById(saved.id);
    expect(fetched.sections[0].items).toHaveLength(2);
    expect(fetched.sections[0].items[0]).toMatchObject({
      description: 'ציוד בדיקה',
      quotedPrice: '10.0050',
      location: 'סלון',
    });
    expect(fetched.totals.subtotal).toBe('20.02');
  });
  test('percentage, target precedence, zero target, VAT and half-up rounding authoritative', async () => {
    const { quote } = await withLine();
    expect(quote.totals).toMatchObject({
      subtotal: '10.01',
      pretax: '10.01',
      vat: '1.80',
      total: '11.81',
    });
    const input = { ...payload(quote), discountPercent: '10' };
    const discounted = await quotationService().save(
      quote.id,
      input,
      quotationActor,
    );
    expect(discounted.totals.pretax).toBe('9.01');
    const target = await quotationService().save(
      quote.id,
      { ...payload(discounted), targetPretaxAmount: '7.00' },
      quotationActor,
    );
    expect(target.totals.total).toBe('8.26');
    const zero = await quotationService().save(
      quote.id,
      { ...payload(target), targetPretaxAmount: '0' },
      quotationActor,
    );
    expect(zero.totals.total).toBe('0.00');
  });
  test('concurrent saves produce one success, one domain409 and no lost update', async () => {
    const { quote } = await withLine();
    const input = payload(quote);
    const outcomes = await Promise.allSettled([
      quotationService().save(
        quote.id,
        { ...input, internalNotes: 'one' },
        quotationActor,
      ),
      quotationService().save(
        quote.id,
        { ...input, internalNotes: 'two' },
        { ...quotationActor, id: otherActor },
      ),
    ]);
    expect(
      outcomes.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    const failed = outcomes.find((result) => result.status === 'rejected');
    expect(failed).toMatchObject({
      status: 'rejected',
      reason: { status: 409 },
    });
    expect((await quotationService().getById(quote.id)).version).toBe(
      quote.version + 1,
    );
  });
  test('archived catalogue items remain on existing lines but cannot be newly selected', async () => {
    const { quote, catalogue } = await withLine();
    await catalogueService().update(catalogue.id, { status: 'archived' });
    const preserved = await quotationService().save(
      quote.id,
      payload(quote),
      quotationActor,
    );
    expect(preserved.sections[0].items[0].catalogueItemId).toBe(catalogue.id);
    const input = payload(preserved);
    input.sections[0].items.push({
      ...input.sections[0].items[0],
      id: randomUUID(),
    });
    await expect(
      quotationService().save(quote.id, input, quotationActor),
    ).rejects.toMatchObject({ status: 400 });
  });
  test('usage counts new selections once, not autosaves, and isolates actors', async () => {
    const { quote, catalogue } = await withLine();
    await quotationService().save(quote.id, payload(quote), quotationActor);
    const usage = await CatalogueItemUsage.findOne({
      where: { userId: actor, catalogueItemId: catalogue.id },
    });
    expect(usage?.selectionCount).toBe(1);
    expect(
      await CatalogueItemUsage.count({
        where: { userId: otherActor, catalogueItemId: catalogue.id },
      }),
    ).toBe(0);
  });
  test('incompatible and unavailable items never enter suggestions despite personal usage', async () => {
    const { catalogue } = await withLine({
      systemType: 'VRF',
      equipmentRole: 'indoor',
    });
    const results = await catalogueService().search(
      { systemType: 'SINGLE', search: catalogue.sku },
      actor,
    );
    expect(results).toEqual([]);
    await catalogueService().update(catalogue.id, { status: 'nosell' });
    expect(
      await catalogueService().search({ search: catalogue.sku }, actor),
    ).toEqual([]);
  });
  test('duplicate SKU conflicts require explicit winner and cannot both activate', async () => {
    const sku = randomUUID();
    const a = await CatalogueItem.create(
      itemAttributes({ sku, status: 'conflict' }),
    );
    const b = await CatalogueItem.create(
      itemAttributes({ sku, status: 'conflict' }),
    );
    expect(await catalogueService().search({ search: sku }, actor)).toEqual([]);
    const outcomes = await Promise.allSettled([
      catalogueService().update(a.id, { status: 'active' }),
      catalogueService().update(b.id, { status: 'active' }),
    ]);
    expect(
      outcomes.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      outcomes.find((result) => result.status === 'rejected'),
    ).toMatchObject({ reason: { status: 409 } });
  });
  test('zero price is a required warning: review blocks approval until acknowledged; self approval allowed', async () => {
    const { quote } = await withLine({ price: '0' });
    expect(
      quote.warnings.some((warning) => warning.text.includes('מחיר 0')),
    ).toBe(true);
    const review = await quotationService().transition(
      quote.id,
      { version: quote.version, status: QUOTATION_STATUS.REVIEW },
      quotationActor,
    );
    await expect(
      quotationService().transition(
        quote.id,
        { version: review.version, status: 'approved' },
        quotationActor,
      ),
    ).rejects.toMatchObject({ status: 409 });
    const acknowledged = await quotationService().acknowledge(
      quote.id,
      {
        version: review.version,
        warningKeys: review.warnings.map((warning) => warning.key),
      },
      actor,
    );
    const approved = await quotationService().transition(
      quote.id,
      { version: acknowledged.version, status: 'approved' },
      quotationActor,
    );
    expect(approved.approvedById).toBe(actor);
    await expect(
      quotationService().save(approved.id, payload(approved), quotationActor),
    ).rejects.toMatchObject({ status: 409 });
    const reopened = await quotationService().transition(
      quote.id,
      { version: approved.version, status: 'draft' },
      quotationActor,
    );
    expect(reopened.id).toBe(approved.id);
  });
  test('rule changes invalidate draft acknowledgements and approved quotes retain policy snapshot', async () => {
    const { quote } = await withLine({ price: '0' });
    const acknowledged = await quotationService().acknowledge(
      quote.id,
      {
        version: quote.version,
        warningKeys: quote.warnings.map((warning) => warning.key),
      },
      actor,
    );
    await QuotationRule.update(
      { version: 2 },
      { where: { key: 'zero_price' } },
    );
    const fetched = await quotationService().getById(quote.id);
    expect(fetched.warnings.every((warning) => !warning.acknowledged)).toBe(
      true,
    );
    expect(fetched.ruleConfigFingerprint).not.toBe(
      acknowledged.ruleConfigFingerprint,
    );
    const stored = await Quotation.findByPk(quote.id);
    expect(stored?.ruleConfiguration).toEqual(acknowledged.ruleConfiguration);

    await expect(
      quotationService().acknowledge(
        quote.id,
        {
          version: acknowledged.version,
          warningKeys: acknowledged.warnings.map((warning) => warning.key),
        },
        actor,
      ),
    ).rejects.toMatchObject({ status: 400 });
    const fresh = await quotationService().acknowledge(
      quote.id,
      {
        version: acknowledged.version,
        warningKeys: fetched.warnings.map((warning) => warning.key),
      },
      actor,
    );
    const review = await quotationService().transition(
      quote.id,
      { version: fresh.version, status: 'review' },
      quotationActor,
    );
    const approved = await quotationService().transition(
      quote.id,
      { version: review.version, status: 'approved' },
      quotationActor,
    );
    await QuotationRule.update(
      { version: 3 },
      { where: { key: 'zero_price' } },
    );
    expect(
      (await quotationService().getById(approved.id)).ruleConfigFingerprint,
    ).toBe(approved.ruleConfigFingerprint);
  });
  test('saving content invalidates acknowledgements and returns to draft', async () => {
    const { quote } = await withLine({ price: '0' });
    const acknowledged = await quotationService().acknowledge(
      quote.id,
      {
        version: quote.version,
        warningKeys: quote.warnings.map((warning) => warning.key),
      },
      actor,
    );
    const saved = await quotationService().save(
      quote.id,
      { ...payload(acknowledged), internalNotes: 'changed' },
      quotationActor,
    );
    expect(saved.acknowledgedWarnings).toEqual([]);
    expect(saved.warnings.every((warning) => !warning.acknowledged)).toBe(true);
  });
  test('unknown catalogue ID cannot create a manual000 line or partial data', async () => {
    const { quote } = await withLine();
    const input = payload(quote);
    input.sections[0].items[0].catalogueItemId = randomUUID();
    await expect(
      quotationService().save(quote.id, input, quotationActor),
    ).rejects.toMatchObject({ status: 400 });
    expect((await quotationService().getById(quote.id)).version).toBe(
      quote.version,
    );
  });
  test('seed keeps five duplicate groups quarantined and zero price selectable', async () => {
    await sequelize.query(
      await readFile(
        join(
          process.cwd(),
          'migrations/2026-10-31-quotation-catalogue-seed.sql',
        ),
        'utf8',
      ),
    );
    expect(
      await CatalogueItem.count({
        where: {
          status: 'conflict',
          sku: [
            'ELVICCI-180A/WS',
            'PEFY-P40VMX-E1',
            'SUN 10 DUCT',
            'SUN 13 DUCT',
            'SUN 19 DUCT',
          ],
        },
      }),
    ).toBe(10);
    expect(
      await CatalogueItem.count({ where: { status: 'nosell' } }),
    ).toBeGreaterThanOrEqual(8);
    expect(
      await CatalogueItem.count({ where: { status: 'active', price: '0' } }),
    ).toBeGreaterThan(0);
  }, 30000);
});

describe('Review regression coverage', () => {
  test('supported large decimal bounds retain cents exactly', async () => {
    const { quote } = await withLine({ price: '123456789012.3456' });
    const input = payload(quote);
    input.sections[0].items[0].quantity = '87654321.4321';
    const saved = await quotationService().save(
      quote.id,
      input,
      quotationActor,
    );
    expect(saved.totals.subtotal).toBe('10821521067063092717.57');
  });
  test('existing line cannot move into an incompatible destination system', async () => {
    const { quote } = await withLine({
      systemType: 'VRF',
      equipmentRole: 'indoor',
    });
    const input = payload(quote);
    input.sections[0].systemType = 'SINGLE';
    await expect(
      quotationService().save(quote.id, input, quotationActor),
    ).rejects.toMatchObject({ status: 400 });
    expect((await quotationService().getById(quote.id)).version).toBe(
      quote.version,
    );
  });
  test('newly nosell draft item is a required warning; approved history retains captured status', async () => {
    const { quote, catalogue } = await withLine();
    await catalogueService().update(catalogue.id, { status: 'nosell' });
    const current = await quotationService().getById(quote.id);
    expect(
      current.warnings.some((warning) => warning.text.includes('לא למכור')),
    ).toBe(true);
    const review = await quotationService().transition(
      quote.id,
      { version: current.version, status: 'review' },
      quotationActor,
    );
    await expect(
      quotationService().transition(
        quote.id,
        { version: review.version, status: 'approved' },
        quotationActor,
      ),
    ).rejects.toMatchObject({ status: 409 });
    const ack = await quotationService().acknowledge(
      quote.id,
      {
        version: review.version,
        warningKeys: review.warnings.map((warning) => warning.key),
      },
      actor,
    );
    const approved = await quotationService().transition(
      quote.id,
      { version: ack.version, status: 'approved' },
      quotationActor,
    );
    await catalogueService().update(catalogue.id, { status: 'active' });
    const history = await quotationService().getById(approved.id);
    expect(history.sections[0].items[0].catalogueStatus).toBe('nosell');
    expect(
      history.warnings.some((warning) => warning.text.includes('לא למכור')),
    ).toBe(true);
  });
  test('aggregate GET blocks a concurrent save and never mixes parent version with new lines', async () => {
    const { quote } = await withLine();
    const sectionService = services.sections;
    if (!sectionService) {
      throw new Error('Missing section test service');
    }
    const originalRepository = new QuotationSectionRepository();
    const signal: {
      reached: (() => void) | null;
      release: (() => void) | null;
    } = { reached: null, release: null };
    const reached = new Promise<void>((resolve) => {
      signal.reached = resolve;
    });
    const release = new Promise<void>((resolve) => {
      signal.release = resolve;
    });
    const spy = jest
      .spyOn(sectionService, 'list')
      .mockImplementationOnce(async (parentIds, transaction) => {
        signal.reached?.();
        await release;
        return originalRepository.list(parentIds, transaction);
      });
    const reading = quotationService().getById(quote.id);
    await reached;
    const input = payload(quote);
    input.sections[0].items[0].quotedPrice = '20';
    const completed = { value: false };
    const saving = quotationService()
      .save(quote.id, input, quotationActor)
      .then((saved) => {
        completed.value = true;
        return saved;
      });
    try {
      await wait(30);
      expect(completed.value).toBe(false);
    } finally {
      signal.release?.();
      spy.mockRestore();
    }
    const read = await reading;
    const saved = await saving;
    expect(read.version).toBe(quote.version);
    expect(read.sections[0].items[0].quotedPrice).toBe('10.0050');
    expect(saved.version).toBe(quote.version + 1);
  });
  test('cursor pages expose all saved quotations, joined customer search, status and invalid-cursor errors', async () => {
    const a = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      ),
      b = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      );
    const seen = new Set<string>();
    const pages: { cursor: string | null } = { cursor: null };
    do {
      const page = await quotationService().list(
        {
          batchSize: 3,
          ...(pages.cursor ? { batchCursor: pages.cursor } : {}),
        },
        actor,
      );
      for (const item of page.items) {
        expect(seen.has(item.id)).toBe(false);
        seen.add(item.id);
      }
      pages.cursor = page.nextCursor;
    } while (pages.cursor);
    expect(seen.has(a.id) && seen.has(b.id)).toBe(true);
    const customerSearch = await quotationService().list(
      {
        search: 'לקוח בדיקה',
      },
      actor,
    );
    expect(customerSearch.items.length).toBeGreaterThan(0);
    expect(customerSearch.items[0]).toHaveProperty(
      'customerName',
      'לקוח בדיקה',
    );
    const page = await quotationService().list({ batchSize: 1 }, actor);
    expect(page.nextCursor).not.toBeNull();
    if (!page.nextCursor) {
      throw new Error('Expected another page');
    }
    await expect(
      quotationService().list(
        {
          batchCursor: page.nextCursor,
          status: 'draft',
        },
        actor,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      quotationService().list({ batchCursor: 'garbage' }, actor),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('Remaining aggregate write guards', () => {
  test.each(['sections', 'items'])(
    'duplicate%s rejects atomically',
    async (kind) => {
      const { quote } = await withLine();
      const input = payload(quote);
      if (kind === 'sections') {
        input.sections.push({ ...input.sections[0] });
      }
      if (kind === 'items') {
        input.sections[0].items.push({ ...input.sections[0].items[0] });
      }
      await expect(
        quotationService().save(quote.id, input, quotationActor),
      ).rejects.toMatchObject({ status: 400 });
      expect((await quotationService().getById(quote.id)).version).toBe(
        quote.version,
      );
    },
  );
  test('wrong-brand catalogue selection rejects atomically', async () => {
    const { quote } = await withLine();
    await expect(
      quotationService().save(
        quote.id,
        { ...payload(quote), brand: 'תדיראן' },
        quotationActor,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect((await quotationService().getById(quote.id)).brand).toBe('אלקטרה');
  });
  test('wrong project/customer relation and invalid transitions reject without mutation', async () => {
    const { quote } = await withLine();
    await expect(
      quotationService().save(
        quote.id,
        {
          ...payload(quote),
          customerId: randomUUID(),
          projectId: randomUUID(),
        },
        quotationActor,
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      quotationService().transition(
        quote.id,
        { version: quote.version, status: 'approved' },
        quotationActor,
      ),
    ).rejects.toMatchObject({ status: 409 });
    const empty = await quotationService().create(
      { customerId, projectId },
      quotationActor,
    );
    await expect(
      quotationService().transition(
        empty.id,
        { version: empty.version, status: 'review' },
        quotationActor,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
  test('same actor selecting two items in reverse order across quotations never deadlocks', async () => {
    const a = await CatalogueItem.create(itemAttributes()),
      b = await CatalogueItem.create(itemAttributes());
    const one = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      ),
      two = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      );
    const makeInput = (
      quote: IQuotationView,
      items: CatalogueItem[],
    ): SaveQuotationDto => ({
      ...payload(quote),
      sections: [
        {
          id: randomUUID(),
          title: '',
          systemType: 'GEN',
          items: items.map((item) => ({
            id: randomUUID(),
            catalogueItemId: item.id,
            parentItemId: null,
            description: item.description,
            quotedPrice: item.price,
            quantity: '1',
            location: '',
            circuit: null,
            requestedCapacityBtu: null,
          })),
        },
      ],
    });
    const usage = services.usage;
    if (!usage) {
      throw new Error('Usage test service unavailable');
    }
    const originalRepository = new CatalogueItemUsageRepository();
    const firstCalls = new Set<object>();
    const barrier: { release: (() => void) | null } = { release: null };
    const bothStarted = new Promise<void>((resolve) => {
      barrier.release = resolve;
    });
    const spy = jest
      .spyOn(usage, 'record')
      .mockImplementation(async (userId, catalogueItemId, transaction) => {
        const first = !firstCalls.has(transaction);
        firstCalls.add(transaction);
        if (first) {
          if (firstCalls.size === 2) {
            barrier.release?.();
          }
          await bothStarted;
        }
        await originalRepository.record(userId, catalogueItemId, transaction);
        if (first) {
          await wait(30);
        }
      });
    try {
      const outcomes = await Promise.allSettled([
        quotationService().save(one.id, makeInput(one, [a, b]), quotationActor),
        quotationService().save(two.id, makeInput(two, [b, a]), quotationActor),
      ]);
      expect(outcomes.every((outcome) => outcome.status === 'fulfilled')).toBe(
        true,
      );
    } finally {
      spy.mockRestore();
    }
    const counts = await CatalogueItemUsage.findAll({
      where: { userId: actor, catalogueItemId: [a.id, b.id] },
    });
    expect(counts.map((count) => count.selectionCount)).toEqual([2, 2]);
  });
});

describe('Quotation deletion on real PostgreSQL', () => {
  test('delete grant survives normalized schema migration', async () => {
    const [permissions] = await sequelize.query(
      "SELECT key FROM permissions WHERE key = 'quotations.delete'",
    );
    expect(permissions).toEqual([{ key: 'quotations.delete' }]);
    const [removed] = await sequelize.query(
      "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND (table_name, column_name) IN (('permissions','feature'),('permissions','action'),('quotations','rule_config_fingerprint'),('project_stage_transitions','updated_at'))",
    );
    expect(removed).toEqual([]);
    const [grants] = await sequelize.query(
      "SELECT role FROM role_permissions WHERE permission_key = 'quotations.delete'",
    );
    expect(grants).toEqual([{ role: 'system_admin' }]);
    const [existing] = await sequelize.query(
      "SELECT role FROM role_permissions WHERE permission_key = 'quotations.read' ORDER BY role::text",
    );
    expect(existing).toEqual([{ role: 'engineer' }, { role: 'system_admin' }]);
  });

  test.each(Object.values(QUOTATION_STATUS))(
    'soft deletes %s while retaining child rows and policy snapshot',
    async (status) => {
      const { quote } = await withLine();
      await Quotation.update(
        {
          status,
          cancelledFromStatus:
            status === QUOTATION_STATUS.CANCELLED
              ? QUOTATION_STATUS.DRAFT
              : null,
        },
        { where: { id: quote.id } },
      );
      const before = await Quotation.findByPk(quote.id);
      await quotationService().delete(
        quote.id,
        { version: quote.version },
        otherActor,
      );
      const deleted = await Quotation.findByPk(quote.id, { paranoid: false });
      expect(deleted).toMatchObject({
        status,
        number: quote.number,
        updatedById: otherActor,
        version: quote.version + 1,
      });
      expect(deleted?.deletedAt).toBeInstanceOf(Date);
      expect(deleted?.ruleConfiguration).toEqual(before?.ruleConfiguration);
      expect(
        await QuotationSection.count({ where: { quotationId: quote.id } }),
      ).toBe(1);
      expect(
        await QuotationItem.count({
          where: { sectionId: quote.sections[0].id },
        }),
      ).toBe(1);
      await expect(quotationService().getById(quote.id)).rejects.toMatchObject({
        status: 404,
      });
      expect(
        (await quotationService().list({ search: quote.number }, actor)).items,
      ).toEqual([]);
      expect(
        await quotationService().statusCounts({ search: quote.number }, actor),
      ).toEqual({ all: 0, draft: 0, review: 0, approved: 0, cancelled: 0 });
      await expect(
        quotationService().delete(
          quote.id,
          { version: quote.version + 1 },
          actor,
        ),
      ).rejects.toMatchObject({ status: 404 });
      const next = await quotationService().create(
        { customerId, projectId },
        quotationActor,
      );
      expect(next.number).not.toBe(quote.number);
    },
  );
  test('stale and absent quotation deletes fail without changing the aggregate', async () => {
    const { quote } = await withLine();
    await expect(
      quotationService().delete(
        quote.id,
        { version: quote.version - 1 },
        otherActor,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(await quotationService().getById(quote.id)).toMatchObject({
      version: quote.version,
      updatedById: actor,
    });
    await expect(
      quotationService().delete(randomUUID(), { version: 1 }, actor),
    ).rejects.toMatchObject({ status: 404 });
  });
  test.each(['save', 'approve', 'delete'])(
    'concurrent %s and delete commit one operation without lost updates',
    async (operation) => {
      const { quote } = await withLine();
      const current =
        operation === 'approve'
          ? await quotationService().transition(
              quote.id,
              { version: quote.version, status: QUOTATION_STATUS.REVIEW },
              quotationActor,
            )
          : quote;
      const mutations: Record<string, () => Promise<unknown>> = {
        save: () =>
          quotationService().save(
            current.id,
            { ...payload(current), internalNotes: 'concurrent save' },
            quotationActor,
          ),
        approve: () =>
          quotationService().transition(
            current.id,
            { version: current.version, status: QUOTATION_STATUS.APPROVED },
            quotationActor,
          ),
        delete: () =>
          quotationService().delete(
            current.id,
            { version: current.version },
            actor,
          ),
      };
      const outcomes = await Promise.allSettled([
        mutations[operation](),
        quotationService().delete(
          current.id,
          { version: current.version },
          otherActor,
        ),
      ]);
      expect(
        outcomes.filter((outcome) => outcome.status === 'fulfilled'),
      ).toHaveLength(1);
      const failure = outcomes.find((outcome) => outcome.status === 'rejected');
      expect(failure?.status).toBe('rejected');
      if (failure?.status === 'rejected') {
        const reason: unknown = failure.reason;
        if (
          typeof reason !== 'object' ||
          reason === null ||
          !('status' in reason)
        ) {
          throw new Error(
            'Expected a rejected quotation mutation with an HTTP status',
          );
        }
        expect([404, 409]).toContain(reason.status);
      }
      const stored = await Quotation.findByPk(current.id, { paranoid: false });
      expect(stored?.version).toBe(current.version + 1);
      expect(
        await QuotationItem.count({
          where: { sectionId: current.sections[0].id },
        }),
      ).toBe(1);
      if (stored?.deletedAt) {
        expect(stored.internalNotes).toBe(current.internalNotes);
        expect(stored.status).toBe(current.status);
      }
    },
  );
});
