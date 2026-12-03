import { QueryTypes } from 'sequelize';
import { isUUID } from 'class-validator';
import { Sequelize } from 'sequelize-typescript';
import { toContainsPattern } from '@Utilities/query.utility';
import { ProviderNames } from '@Providers/database/provider-names';
import { Injectable, Inject, BadRequestException } from '@nestjs/common';
import { ContactDirectoryPageDto } from './dto/contact-directory-page.dto';
import { REUSABLE_CONTACT_FILTER } from './constants/contact-directory.constant';

export interface IContactUsage {
  id: string;
  name: string;
}
export interface IDirectoryRow {
  id: string;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  customerId: string | null;
  customer: IContactUsage | null;
  projects: (IContactUsage & { parentProjectId: string | null })[];
}

const PAGE_SIZE = 50;
const position = (cursor?: string) => {
  if (!cursor) return { name: null, id: null };
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString(),
    );
    if (
      Array.isArray(value) &&
      value.length === 2 &&
      typeof value[0] === 'string' &&
      value[0].length <= 200 &&
      typeof value[1] === 'string' &&
      isUUID(value[1])
    ) {
      return { name: String(value[0]), id: String(value[1]) };
    }
  } catch {}
  throw new BadRequestException('סמן רשימת אנשי הקשר אינו תקין');
};

@Injectable()
export class ContactDirectoryPageRepository {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly db: Sequelize,
  ) {}

  async page(input: ContactDirectoryPageDto, canReadCustomer: boolean) {
    const after = position(input.cursor);
    const search = input.search?.trim() ?? '';
    const rows = await this.db.query<IDirectoryRow>(
      `WITH selected AS (
        SELECT id, name, phone, role, email, customer_id FROM customer_contacts AS "CustomerContact"
        WHERE deleted_at IS NULL AND ${REUSABLE_CONTACT_FILTER}
        AND ($afterId::uuid IS NULL OR (name,id)>($afterName::text,$afterId::uuid))
        AND ($all::boolean OR name ILIKE $pattern OR phone ILIKE $pattern OR email ILIKE $pattern OR role ILIKE $pattern)
        ORDER BY name,id LIMIT $limit
      )
      SELECT s.id,s.name,s.phone,s.role,s.email,c.id AS "customerId",
        CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.name) END AS customer,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'parentProjectId',p.parent_project_id) ORDER BY p.name,p.id)
          FROM project_contact_links l JOIN projects p ON p.id=l.project_id AND p.deleted_at IS NULL
          WHERE l.contact_id=s.id),'[]'::jsonb) AS projects
      FROM selected s LEFT JOIN customers c ON $canReadCustomer::boolean AND c.id=s.customer_id AND c.deleted_at IS NULL
      ORDER BY s.name,s.id`,
      {
        type: QueryTypes.SELECT,
        bind: {
          afterId: after.id,
          afterName: after.name,
          all: !search,
          pattern: toContainsPattern(search),
          limit: PAGE_SIZE + 1,
          canReadCustomer,
        },
      },
    );
    const items = rows.slice(0, PAGE_SIZE);
    const last = items.at(-1);
    const nextCursor =
      last && rows.length > PAGE_SIZE
        ? Buffer.from(JSON.stringify([last.name, last.id])).toString(
            'base64url',
          )
        : null;
    return { items, nextCursor };
  }
}
