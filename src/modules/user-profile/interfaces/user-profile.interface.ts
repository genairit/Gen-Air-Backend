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

export interface IFlaggedPerson {
  name: string;
  userId: string;
  isConsultant: boolean;
  isPlanApprover: boolean;
  isQuoteApprover: boolean;
}
