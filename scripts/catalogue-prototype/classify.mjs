// Port of the prototype's brand / role / BTU classification (docs/prototype/index.html, classify()).
// Only what the import needs: which rows are AC equipment (must be reviewed by a person) and the brand/BTU.
export const BRANDS = [
  ['LG', /\bLG\b|אל ג'י|אל.ג'י/i],
  ['סמסונג', /סמסונג|samsung/i],
  ['מיצובישי אלקטריק', /מיצובישי\s*אלקטריק|mitsubishi electric/i],
  ['מיצובישי HEAVY', /HEAVY|מיצובישי\s*היבי/i],
  ['דייקין', /די{1,2}קי{0,2}ן|daikin/i],
  ['טורנדו', /טורנדו|tornado/i],
  ['הייסנס', /הייסנס|hisense/i],
  ['אלקטרה', /אלקטרה|electra/i],
  ['תדיראן', /תדיר?אן|tadiran/i],
  ['טושיבה', /טושיבה|toshiba/i],
  ['גרי', /\bגרי\b|gree/i],
  ['אוקס', /אוקס|\baux\b/i],
  ['מידאה', /מידאה|midea/i],
];

const ACCESSORY =
  /^(פילטר|פנל|פאנל|שסתום|קופסת|ערכת|דמפר|הכנה|פירוק|התקנ|מפצל|חנוכי|שלט|טרמוסטט|בקר|פיקוד|מודול|מערכת קול|כיסוי|משאבת)/;

/** Rows that are internal lines of the prototype, not products. */
export const isInternalLine = (sku) =>
  sku === 'REFUND' || /^Discount/i.test(sku);

export const classifyRow = ([sku, rawDescription, param]) => {
  const description = String(rawDescription ?? '')
    .replace(/^"/, '')
    .trim();
  const all = `${description} ${sku}`;
  const brand = (BRANDS.find(([, re]) => re.test(all)) ?? [''])[0];
  const core = description.replace(/\(\s*כולל[^)]*\)?/g, ' ').trim();
  const isCentral =
    /קול\s*מאסטר|COOL\s*MASTER|בקר\s*מרכזי|שלט\s*מרכזי|פיקוד\s*מרכזי|לשליטה\s*עד/i.test(
      all,
    );
  const isOutdoor = !isCentral && !ACCESSORY.test(core) && /מעבה/.test(core);
  const isIndoor =
    !isCentral &&
    !ACCESSORY.test(core) &&
    (/מאייד|קסטה|קאסט/.test(core) || /^מזגן/.test(core));
  const btuMatch =
    String(param ?? '')
      .replace(/,/g, '')
      .match(/(\d{4,6})\s*BTU/i) ??
    description.replace(/,/g, '').match(/(\d{4,6})\s*BTU/i);

  return {
    brand,
    description,
    isEquipment: isOutdoor || isIndoor,
    capacityBtu: btuMatch ? Number(btuMatch[1]) : null,
  };
};
