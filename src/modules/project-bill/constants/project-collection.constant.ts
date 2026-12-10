export const COLLECTION_STAGES = {
  EXECUTION: 'execution',
  COLLECTION: 'collection',
  CLAIM: 'claim',
  FINISHED: 'finished',
} as const;

export type CollectionStageType =
  (typeof COLLECTION_STAGES)[keyof typeof COLLECTION_STAGES];

export const COLLECTION_STAGE_VALUES: CollectionStageType[] =
  Object.values(COLLECTION_STAGES);
