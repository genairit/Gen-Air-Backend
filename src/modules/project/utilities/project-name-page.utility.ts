import type {
  ICursorPage,
  ICursorPosition,
} from '@Interfaces/cursor-page.interface';

import { isObject } from '@Utilities/object.utility';
import { BadRequestException } from '@nestjs/common';
import { type Order, literal, type WhereOptions } from 'sequelize';
import { decodeCursor } from '@Utilities/cursor-pagination.utility';

export type ProjectNameSort = 'asc' | 'desc';
type ProjectNamePosition = ICursorPosition & { name: string };

const orderDirection = { asc: 'ASC', desc: 'DESC' } as const;
const comparison = { asc: '>', desc: '<' } as const;

const nameKey = (source: '"Project"."name"' | ':cursorName') =>
  `(ARRAY(SELECT CASE WHEN part[1] IS NULL THEN 't' || part[2]
      ELSE 'n' || lpad(length(ltrim(part[1], '0'))::text, 4, '0') || ltrim(part[1], '0') END
    FROM regexp_matches(translate(lower(${source}), 'ךםןףץ', 'כמנפצ'),
      '([0-9]+)|([^0-9]+)', 'g') WITH ORDINALITY AS pieces(part, seq)
    ORDER BY seq) COLLATE "C")`;

const columnKey = nameKey('"Project"."name"');

export const projectNamePageOptions = (
  sort: ProjectNameSort,
  cursor: string | null,
) => {
  const order: Order = [
    [literal(columnKey), orderDirection[sort]],
    ['id', orderDirection[sort]],
  ];
  const where: WhereOptions[] = [];
  if (!cursor) return { order, where, replacements: {} };
  const position = decodeCursor(cursor);
  if (!position) throw new BadRequestException('Invalid name sorting cursor');
  const payload: unknown = JSON.parse(
    Buffer.from(cursor, 'base64url').toString(),
  );
  if (
    !isObject(payload) ||
    payload.nameSort !== sort ||
    typeof payload.name !== 'string'
  )
    throw new BadRequestException(
      'Cursor does not match the requested name sort',
    );
  return {
    order,
    where: [
      literal(
        `(${columnKey}, "Project"."id") ${comparison[sort]} (${nameKey(':cursorName')}, CAST(:cursorId AS uuid))`,
      ),
    ],
    replacements: { cursorName: payload.name, cursorId: position.id },
  };
};

export function toProjectNamePage<T extends ProjectNamePosition>(
  rows: T[],
  size: number,
  nameSort: ProjectNameSort,
): ICursorPage<T> {
  const items = rows.slice(0, size);
  const last = items.at(-1);
  if (!last || rows.length <= size) return { items, nextCursor: null };
  const { id, name, createdAt } = last;
  const nextCursor = Buffer.from(
    JSON.stringify({ id, name, createdAt, nameSort }),
  ).toString('base64url');
  return { items, nextCursor };
}
