import {
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';

import type {
  SaveBoqParamsDto,
  SaveBoqPricesDto,
  SaveBoqEstimateDto,
  SaveBoqSmokeItemsDto,
} from './dto/boq-estimate.dto';

import type {
  TBoqScope,
  IBoqParams,
  IBoqEstimate,
  IBoqQuestion,
  IBoqPriceItem,
  IBoqSmokeItem,
  IBoqEstimateData,
  IBoqModelMapEntry,
  IBoqEstimateResult,
  IBoqPricingContext,
  IBoqEstimateListItem,
  IBoqCatalogueFallback,
} from './boq-estimate.interface';

import {
  validateParams,
  validateEstimateData,
} from './boq-estimate.validation';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { computeEstimate } from './boq-estimate.engine';
import { hasPermission } from '@Utilities/permission.utility';
import { PERMISSIONS } from '@Constants/authorization.constant';
import { ProviderNames } from '@Providers/database/provider-names';
import type { IAuthorizedUser } from '@Interfaces/authorized-user.interface';

interface IEstimateRow {
  id: string;
  name: string;
  updatedAt: Date;
  scope: TBoqScope;
  projectId: string;
  data: IBoqEstimateData;
  quotationId: string | null;
}

interface ISettingsRow {
  params: IBoqParams;
  modelMap: IBoqModelMapEntry[];
}

export interface IBoqSettings {
  params: IBoqParams;
  prices: IBoqPriceItem[];
  smokeItems: IBoqSmokeItem[];
  modelMap: IBoqModelMapEntry[];
}

const ESTIMATE_COLUMNS = `id, project_id AS "projectId", quotation_id AS "quotationId", name, scope, data, updated_at AS "updatedAt"`;

/** Price lists and per-project BOQ estimates; every estimate is priced on the server from the live lists. */
@Injectable()
export class BoqEstimateService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  async settings(): Promise<IBoqSettings> {
    const [prices, smokeItems, settings] = await Promise.all([
      this.prices(),
      this.smokeItems(),
      this.engineSettings(),
    ]);

    return { prices, smokeItems, ...settings };
  }

  async savePrices(
    input: SaveBoqPricesDto,
    user: IAuthorizedUser,
  ): Promise<IBoqSettings> {
    const items = this.unique(input.items, 'code');
    await this.sequelize.transaction(async (transaction) => {
      await this.sequelize.query(
        `DELETE FROM boq_price_items WHERE NOT (code = ANY($codes::text[]))`,
        {
          transaction,
          type: QueryTypes.DELETE,
          bind: { codes: items.map((item) => item.code) },
        },
      );
      for (const [index, item] of items.entries()) {
        await this.sequelize.query(
          `INSERT INTO boq_price_items (code, description, unit, price, category, sort_order, updated_by_id, updated_at)
           VALUES ($code, $description, $unit, $price, $category, $sort, $user, now())
           ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description, unit = EXCLUDED.unit,
             price = EXCLUDED.price, category = EXCLUDED.category, sort_order = EXCLUDED.sort_order,
             updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
          {
            transaction,
            type: QueryTypes.INSERT,
            bind: { ...item, sort: index, user: user.id },
          },
        );
      }
    });

    return this.settings();
  }

  async saveSmokeItems(
    input: SaveBoqSmokeItemsDto,
    user: IAuthorizedUser,
  ): Promise<IBoqSettings> {
    const items = this.unique(input.items, 'code');
    await this.sequelize.transaction(async (transaction) => {
      await this.sequelize.query(
        `DELETE FROM boq_smoke_items WHERE NOT (code = ANY($codes::text[]))`,
        {
          transaction,
          type: QueryTypes.DELETE,
          bind: { codes: items.map((item) => item.code) },
        },
      );
      for (const [index, item] of items.entries()) {
        await this.sequelize.query(
          `INSERT INTO boq_smoke_items (code, description, unit, net, kind, waste, group_name, sort_order, updated_by_id, updated_at)
           VALUES ($code, $description, $unit, $net, $kind, $waste, $group, $sort, $user, now())
           ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description, unit = EXCLUDED.unit,
             net = EXCLUDED.net, kind = EXCLUDED.kind, waste = EXCLUDED.waste, group_name = EXCLUDED.group_name,
             sort_order = EXCLUDED.sort_order, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
          {
            transaction,
            type: QueryTypes.INSERT,
            bind: {
              ...item,
              waste: item.waste ?? false,
              sort: index,
              user: user.id,
            },
          },
        );
      }
    });

    return this.settings();
  }

  async saveParams(
    input: SaveBoqParamsDto,
    user: IAuthorizedUser,
  ): Promise<IBoqSettings> {
    const params = validateParams(input.params);
    await this.sequelize.query(
      `INSERT INTO boq_engine_settings (id, params, model_map, updated_by_id, updated_at)
       VALUES (1, $params::jsonb, $map::jsonb, $user, now())
       ON CONFLICT (id) DO UPDATE SET params = EXCLUDED.params, model_map = EXCLUDED.model_map,
         updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
      {
        type: QueryTypes.INSERT,
        bind: {
          params: JSON.stringify(params),
          map: JSON.stringify(this.unique(input.modelMap, 'model')),
          user: user.id,
        },
      },
    );

    return this.settings();
  }

  /** Prices an unsaved draft so the editor can show live totals. */
  async preview(input: SaveBoqEstimateDto): Promise<IBoqEstimateResult> {
    const data = validateEstimateData(input.data);

    return computeEstimate(data, input.scope, await this.context(data));
  }

  async list(projectId: string): Promise<IBoqEstimate[]> {
    const rows = await this.sequelize.query<IEstimateRow>(
      `SELECT ${ESTIMATE_COLUMNS} FROM project_boq_estimates
        WHERE project_id = $projectId AND deleted_at IS NULL ORDER BY created_at`,
      { type: QueryTypes.SELECT, bind: { projectId } },
    );

    return Promise.all(rows.map((row) => this.present(row)));
  }

  /** Every estimate across projects for the BOQ list page, newest first. */
  async listAll(): Promise<IBoqEstimateListItem[]> {
    const rows = await this.sequelize.query<
      IEstimateRow & { projectName: string | null; ownerName: string | null }
    >(
      `SELECT e.id, e.project_id AS "projectId", e.quotation_id AS "quotationId", e.name, e.scope, e.data,
              e.updated_at AS "updatedAt", p.name AS "projectName",
              NULLIF(concat_ws(' ', u.first_name, u.last_name), '') AS "ownerName"
         FROM project_boq_estimates e
         LEFT JOIN projects p ON p.id = e.project_id
         LEFT JOIN users u ON u.id = e.created_by_id
        WHERE e.deleted_at IS NULL ORDER BY e.updated_at DESC LIMIT 500`,
      { type: QueryTypes.SELECT },
    );

    return Promise.all(
      rows.map(async (row) => {
        const { result } = await this.present(row);

        return {
          id: row.id,
          name: row.name,
          scope: row.scope,
          projectId: row.projectId,
          projectName: row.projectName,
          ownerName: row.ownerName,
          step: row.data.step ?? 1,
          total: result.total,
          missingPrices: result.missing.length,
          openQuestions: (row.data.questions ?? []).filter(
            (question) => !question.answer,
          ).length,
          updatedAt: new Date(row.updatedAt).toISOString(),
        };
      }),
    );
  }

  async get(id: string): Promise<IBoqEstimate> {
    return this.present(await this.row(id));
  }

  async create(
    projectId: string,
    input: SaveBoqEstimateDto,
    user: IAuthorizedUser,
  ): Promise<IBoqEstimate> {
    const data = await this.guardNew(validateEstimateData(input.data), user);
    await this.assertProject(projectId);
    const [row] = await this.sequelize.query<IEstimateRow>(
      `INSERT INTO project_boq_estimates (project_id, name, scope, data, created_by_id, updated_by_id)
       VALUES ($projectId, $name, $scope, $data::jsonb, $user, $user) RETURNING ${ESTIMATE_COLUMNS}`,
      {
        type: QueryTypes.SELECT,
        bind: {
          projectId,
          name: input.name,
          scope: input.scope,
          data: JSON.stringify(data),
          user: user.id,
        },
      },
    );

    return this.present(row);
  }

  async update(
    id: string,
    input: SaveBoqEstimateDto,
    user: IAuthorizedUser,
  ): Promise<IBoqEstimate> {
    const before = await this.row(id);
    const data = this.guardChanges(
      before.data,
      validateEstimateData(input.data),
      user,
    );
    const [row] = await this.sequelize.query<IEstimateRow>(
      `UPDATE project_boq_estimates SET name = $name, scope = $scope, data = $data::jsonb,
         updated_by_id = $user, updated_at = now()
        WHERE id = $id AND deleted_at IS NULL RETURNING ${ESTIMATE_COLUMNS}`,
      {
        type: QueryTypes.SELECT,
        bind: {
          id,
          name: input.name,
          scope: input.scope,
          data: JSON.stringify(data),
          user: user.id,
        },
      },
    );
    if (!row) {
      throw new NotFoundException('כתב הכמויות לא נמצא');
    }

    return this.present(row);
  }

  async remove(id: string, user: IAuthorizedUser): Promise<void> {
    const [deleted] = await this.sequelize.query<{ id: string }>(
      `UPDATE project_boq_estimates SET deleted_at = now(), updated_by_id = $user
        WHERE id = $id AND deleted_at IS NULL RETURNING id`,
      { type: QueryTypes.SELECT, bind: { id, user: user.id } },
    );
    if (!deleted) {
      throw new NotFoundException('כתב הכמויות לא נמצא');
    }
  }

  private actorName(user: IAuthorizedUser): string {
    return [user.firstName, user.lastName].filter(Boolean).join(' ');
  }

  /**
   * Rules of a saved estimate: who answered a question and when is stamped here, a permanent rule and a
   * sketch approval need an administrator, and the frozen price list is never taken from the client.
   */
  private guardChanges(
    before: IBoqEstimateData,
    after: IBoqEstimateData,
    user: IAuthorizedUser,
  ): IBoqEstimateData {
    const admin = hasPermission(user, PERMISSIONS.SETTINGS_MANAGE);
    const now = new Date().toISOString();
    const earlier = new Map((before.questions ?? []).map((q) => [q.id, q]));
    const questions = after.questions?.map((question): IBoqQuestion => {
      const old = earlier.get(question.id);
      if (Boolean(question.permanent) !== Boolean(old?.permanent) && !admin) {
        throw new ForbiddenException('כלל קבוע – מנהלים בלבד');
      }
      const answered = (question.answer ?? '').trim() !== '';
      if (!answered) {
        return { ...question, by: undefined, at: undefined };
      }
      if (question.answer !== old?.answer) {
        return { ...question, by: this.actorName(user), at: now };
      }

      return {
        ...question,
        by: old?.by ?? question.by,
        at: old?.at ?? question.at,
      };
    });
    let sketch = after.sketch;
    if (sketch && sketch.approved && !before.sketch?.approved) {
      if (!admin) {
        throw new ForbiddenException('אישור סקיצה – מנהלים בלבד');
      }
      sketch = { ...sketch, by: this.actorName(user), approvedAt: now };
    }

    return {
      ...after,
      ...(questions ? { questions } : {}),
      ...(sketch ? { sketch } : {}),
      frozenPrices: before.frozenPrices,
    };
  }

  /** A new estimate starts with the standing rules; anything else marked permanent by a non-administrator is dropped. */
  private async guardNew(
    data: IBoqEstimateData,
    user: IAuthorizedUser,
  ): Promise<IBoqEstimateData> {
    const admin = hasPermission(user, PERMISSIONS.SETTINGS_MANAGE);
    const known = admin
      ? null
      : new Set((await this.rules()).map((rule) => rule.title));
    const questions = data.questions?.map((question) => ({
      ...question,
      permanent:
        admin || known?.has(question.title) ? question.permanent : false,
    }));

    return {
      ...data,
      ...(questions ? { questions } : {}),
      frozenPrices: undefined,
      sketch: data.sketch?.approved ? { approved: false } : data.sketch,
    };
  }

  /** The standing rules: answered questions marked permanent in any estimate, one per title (the newest answer wins). */
  async rules(): Promise<IBoqQuestion[]> {
    const rows = await this.sequelize.query<{ question: IBoqQuestion }>(
      `SELECT q AS question
         FROM project_boq_estimates e
         CROSS JOIN LATERAL jsonb_array_elements(COALESCE(e.data -> 'questions', '[]'::jsonb)) q
        WHERE e.deleted_at IS NULL AND (q ->> 'permanent') = 'true' AND COALESCE(q ->> 'answer', '') <> ''
        ORDER BY e.updated_at DESC`,
      { type: QueryTypes.SELECT },
    );

    return this.unique(
      rows.map((row) => row.question),
      'title',
    );
  }

  /** Locks the price list into the estimate (once), so later list changes do not move a quote that went out. */
  async freezePrices(id: string): Promise<void> {
    const row = await this.row(id);
    if (row.data.frozenPrices) {
      return;
    }
    const frozenPrices = await this.prices();
    await this.sequelize.query(
      `UPDATE project_boq_estimates
          SET data = jsonb_set(data, '{frozenPrices}', $prices::jsonb), updated_at = now()
        WHERE id = $id`,
      { bind: { id, prices: JSON.stringify(frozenPrices) } },
    );
  }

  private async present(row: IEstimateRow): Promise<IBoqEstimate> {
    const context = await this.context(row.data);

    return {
      id: row.id,
      projectId: row.projectId,
      quotationId: row.quotationId,
      name: row.name,
      scope: row.scope,
      data: row.data,
      result: computeEstimate(row.data, row.scope, context),
      updatedAt: new Date(row.updatedAt).toISOString(),
    };
  }

  private async row(id: string): Promise<IEstimateRow> {
    const [row] = await this.sequelize.query<IEstimateRow>(
      `SELECT ${ESTIMATE_COLUMNS} FROM project_boq_estimates WHERE id = $id AND deleted_at IS NULL`,
      { type: QueryTypes.SELECT, bind: { id } },
    );
    if (!row) {
      throw new NotFoundException('כתב הכמויות לא נמצא');
    }

    return row;
  }

  private async assertProject(projectId: string): Promise<void> {
    const found = await this.sequelize.query(
      'SELECT 1 FROM projects WHERE id = $id AND deleted_at IS NULL',
      { type: QueryTypes.SELECT, bind: { id: projectId } },
    );
    if (!found.length) {
      throw new NotFoundException('הפרויקט לא נמצא');
    }
  }

  private async context(data: IBoqEstimateData): Promise<IBoqPricingContext> {
    const [prices, smokeItems, settings] = await Promise.all([
      data.frozenPrices ? Promise.resolve(data.frozenPrices) : this.prices(),
      this.smokeItems(),
      this.engineSettings(),
    ]);
    const priceMap = new Map(prices.map((item) => [item.code, item]));

    return {
      prices: priceMap,
      smokeItems: new Map(smokeItems.map((item) => [item.code, item])),
      params: settings.params,
      catalogue: await this.catalogue(this.codesOf(data, priceMap)),
    };
  }

  private codesOf(
    data: IBoqEstimateData,
    known: Map<string, IBoqPriceItem>,
  ): string[] {
    const codes = new Set<string>();
    for (const type of data.types ?? []) {
      [
        type.equip,
        ...(type.units ?? []).map((unit) => unit.code),
        ...(type.conds ?? []).map((cond) => cond.code),
        ...(type.vent ?? []).map((item) => item.code),
        ...(type.extra ?? []).map((item) => item.code),
      ].forEach((code) => code && !known.has(code) && codes.add(code));
    }

    return [...codes];
  }

  private async catalogue(
    skus: string[],
  ): Promise<Map<string, IBoqCatalogueFallback>> {
    if (!skus.length) {
      return new Map();
    }
    const rows = await this.sequelize.query<
      IBoqCatalogueFallback & { sku: string }
    >(
      `SELECT sku, description, unit, price::float AS price, COALESCE(capacity_btu, 0) AS btu
         FROM catalogue_items WHERE sku = ANY($skus::text[]) AND status = 'active' AND deleted_at IS NULL`,
      { type: QueryTypes.SELECT, bind: { skus } },
    );

    return new Map(rows.map((row) => [row.sku, row]));
  }

  private prices(): Promise<IBoqPriceItem[]> {
    return this.sequelize.query<IBoqPriceItem>(
      `SELECT code, description, unit, price::float AS price, category, sort_order AS "sortOrder"
         FROM boq_price_items ORDER BY sort_order, code`,
      { type: QueryTypes.SELECT },
    );
  }

  private smokeItems(): Promise<IBoqSmokeItem[]> {
    return this.sequelize.query<IBoqSmokeItem>(
      `SELECT code, description, unit, net::float AS net, kind, waste, group_name AS "group", sort_order AS "sortOrder"
         FROM boq_smoke_items ORDER BY sort_order, code`,
      { type: QueryTypes.SELECT },
    );
  }

  private async engineSettings(): Promise<ISettingsRow> {
    const [row] = await this.sequelize.query<ISettingsRow>(
      `SELECT params, model_map AS "modelMap" FROM boq_engine_settings WHERE id = 1`,
      { type: QueryTypes.SELECT },
    );

    return row;
  }

  private unique<T>(items: T[], key: keyof T): T[] {
    return [...new Map(items.map((item) => [item[key], item])).values()];
  }
}
