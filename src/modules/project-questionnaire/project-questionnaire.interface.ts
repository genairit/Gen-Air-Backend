export interface IProjectQuestionnaire {
  mamad: string;
  payHow: string;
  payWith: string;
  special: string;
  sprinklers: string;
  tenantChanges: string;
  standardBrand: string;
  lightingLowering: string;
}

export interface IProjectQuestionnaireResponse {
  updatedAt: string | null;
  answers: Partial<IProjectQuestionnaire> | null;
}
