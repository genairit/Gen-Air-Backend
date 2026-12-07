export interface IUserProfile {
  userId: string;
  createdAt: Date;
  updatedAt: Date;
  isConsultant: boolean;
  isPlanApprover: boolean;
  isQuoteApprover: boolean;
  signatureText: string | null;
  signatureImageUrl: string | null;
}

export type TUserProfileWrite = Omit<IUserProfile, 'createdAt' | 'updatedAt'>;
