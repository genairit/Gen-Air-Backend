export const CLIENT_KINDS = {
  PRIVATE: 'private',
  DEVELOPER: 'developer',
  CONTRACTOR: 'contractor',
  ARCHITECT: 'architect',
  INSTITUTION: 'institution',
} as const;

export type ClientKindType = (typeof CLIENT_KINDS)[keyof typeof CLIENT_KINDS];

export const CLIENT_KIND_VALUES: ClientKindType[] = Object.values(CLIENT_KINDS);
