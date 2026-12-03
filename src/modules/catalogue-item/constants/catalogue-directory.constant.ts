export const CATALOGUE_CATEGORIES = [
  'מאיידים',
  'מעבים',
  'מזגנים',
  'טרמוסטטים',
  'בקרה מרכזית',
  'גרילים',
  'מפוחים',
  'קידוחים',
  'פתחי שרות',
  'תעלות',
  'צנרת',
  'חנוכיות',
  'בוקס',
  'ממ"ד',
  'אוורור',
  'חימום',
  'עבודות',
  'כללי',
];

export const CATALOGUE_SYSTEMS = [
  'VRF',
  'VRF BOX',
  'מולטי',
  'סינגל',
  'מיני מרכזי',
];

const description =
  "btrim(regexp_replace(description, '[(][[:space:]]*כולל[^)]*[)]?', ' ', 'g'))";
const accessory =
  "'^(פילטר|פנל|פאנל|שסתום|קופסת|ערכת|דמפר|הכנה|פירוק|התקנ|מפצל|חנוכי|שלט|טרמוסטט|בקר|פיקוד|מודול|מערכת קול|כיסוי|משאבת)'";
const descriptionAndSku = "concat_ws(' ', description, sku)";

export const DIRECTORY_CATEGORY = `CASE
  WHEN equipment_role = 'central' OR ${descriptionAndSku} ~* 'קול[[:space:]]*מאסטר|COOL[[:space:]]*MASTER|בקר[[:space:]]*מרכזי|שלט[[:space:]]*מרכזי|פיקוד[[:space:]]*מרכזי|לשליטה[[:space:]]*עד' THEN 'בקרה מרכזית'
  WHEN ${description} !~ ${accessory} AND ${description} ~ 'מעבה' THEN 'מעבים'
  WHEN ${description} !~ ${accessory} AND ${description} ~ 'מאייד|קסטה|קאסט' THEN 'מאיידים'
  WHEN ${description} !~ ${accessory} AND ${description} ~ '^מזגן' THEN 'מזגנים'
  WHEN ${description} ~ 'גריל|מפזר|תריס' THEN 'גרילים'
  WHEN ${description} ~ 'מפוח|ונטה' THEN 'מפוחים'
  WHEN ${description} ~ 'טרמוסטט|שלט|בקר' THEN 'טרמוסטטים'
  WHEN ${description} ~ 'קידוח|ניסור' THEN 'קידוחים'
  WHEN ${description} ~ 'פתח[[:space:]]*שר' THEN 'פתחי שרות'
  WHEN ${description} ~ 'תעל|פלנום|שרשור|מרכזיה' THEN 'תעלות'
  WHEN ${description} ~ 'צנרת|צינור|נחושת' THEN 'צנרת'
  WHEN ${descriptionAndSku} ~* 'חנוכי|מפצל|BRANCH' THEN 'חנוכיות'
  WHEN ${description} ~ 'ממ"ד|ממ״ד|עומ"ר|פלאנץ' THEN 'ממ"ד'
  WHEN ${description} ~ 'שסתום|קופסת' THEN 'בוקס'
  WHEN ${description} ~ 'חימום|הידרו' THEN 'חימום'
  WHEN ${description} ~ 'פירוק|התקנ|הכנ|מילוי גז|עבוד' THEN 'עבודות'
  WHEN ${description} ~ 'אוורור|איורור' THEN 'אוורור'
  WHEN equipment_role = 'outdoor' THEN 'מעבים'
  WHEN equipment_role = 'indoor' THEN 'מאיידים'
  WHEN equipment_role = 'unit' THEN 'מזגנים'
  WHEN equipment_role = 'control' THEN 'טרמוסטטים'
  WHEN equipment_role = 'pipe' THEN 'צנרת'
  WHEN equipment_role = 'header' THEN 'חנוכיות'
  ELSE 'כללי'
END`;

export const DIRECTORY_SYSTEM = `CASE
  WHEN ${descriptionAndSku} ~* 'BOX|בוקס' THEN 'VRF BOX'
  WHEN ${descriptionAndSku} ~* 'VRF' THEN 'VRF'
  WHEN ${descriptionAndSku} ~* 'מולטי|multi' THEN 'מולטי'
  WHEN description ~ 'מיני[[:space:]]*מרכזי' THEN 'מיני מרכזי'
  WHEN description ~ 'מזגן[[:space:]]*(עילי|נסתר)|עילי' THEN 'סינגל'
  WHEN system_type = 'VRF' THEN 'VRF'
  WHEN system_type = 'MULTI' THEN 'מולטי'
  WHEN system_type = 'SINGLE' THEN 'סינגל'
  ELSE NULL
END`;
