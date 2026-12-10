import {
  Inject,
  Injectable,
  BadRequestException,
  PayloadTooLargeException,
} from '@nestjs/common';

import {
  ENGINEERING_REFERENCE_MAX_BYTES,
  ENGINEERING_REFERENCE_KEY_VALUES,
} from './engineering-reference.constant';

import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { ProviderNames } from '@Providers/database/provider-names';
import { validateEngineeringReference } from './engineering-reference.validation';
import type { IEngineeringReferenceSet } from './engineering-reference.interface';

@Injectable()
export class EngineeringReferenceService {
  constructor(
    @Inject(ProviderNames.SEQUELIZE) private readonly sequelize: Sequelize,
  ) {}

  list(): Promise<IEngineeringReferenceSet[]> {
    return this.sequelize.query<IEngineeringReferenceSet>(
      `SELECT key, data, updated_at AS "updatedAt" FROM engineering_reference_sets ORDER BY key`,
      { type: QueryTypes.SELECT },
    );
  }

  async save(
    key: string,
    data: unknown,
    userId: string,
  ): Promise<IEngineeringReferenceSet[]> {
    if (!ENGINEERING_REFERENCE_KEY_VALUES.includes(key)) {
      throw new BadRequestException('מערך לא מוכר');
    }
    if (
      Buffer.byteLength(JSON.stringify(data)) > ENGINEERING_REFERENCE_MAX_BYTES
    ) {
      throw new PayloadTooLargeException('המערך גדול מדי');
    }
    const problem = validateEngineeringReference(key, data);
    if (problem) {
      throw new BadRequestException(problem);
    }
    await this.sequelize.query(
      `INSERT INTO engineering_reference_sets (key, data, updated_by_id, updated_at)
       VALUES ($key, $data::jsonb, $user, now())
       ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_by_id = EXCLUDED.updated_by_id, updated_at = now()`,
      {
        type: QueryTypes.INSERT,
        bind: { key, data: JSON.stringify(data), user: userId },
      },
    );

    return this.list();
  }
}
