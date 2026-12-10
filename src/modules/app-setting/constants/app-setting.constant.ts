export const APP_SETTING_KEYS = {
  COMPANY: 'company',
  MAIL_TEMPLATES: 'mailTemplates',
  QUOTE_TERMS: 'quoteTerms',
  CANCEL_REASONS: 'cancelReasons',
  PLAN_CHECKLIST: 'planChecklist',
  UNIT_STATUSES: 'unitStatuses',
  NEXT_STEP_CHIPS: 'nextStepChips',
  ITEM_STAGES: 'itemStages',
  FOLDER_STANDARD: 'folderStandard',
  AGENTS: 'agents',
  MANAGERS: 'managers',
  WIZARD_MEMORY: 'wizardMemory',
  MAIL_ENABLED: 'mailEnabled',
  DRIVE_AUTO_PROVISION: 'driveAutoProvision',
} as const;

export type TAppSettingKey =
  (typeof APP_SETTING_KEYS)[keyof typeof APP_SETTING_KEYS];

export const APP_SETTING_KEY_VALUES: readonly TAppSettingKey[] =
  Object.values(APP_SETTING_KEYS);

export const APP_SETTING_MAX_VALUE_BYTES = 200_000;
