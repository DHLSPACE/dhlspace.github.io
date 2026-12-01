const isText = (value) => typeof value === 'string';
const nonnegative = (value) => Number.isFinite(value) && value >= 0;
const positive = (value) => Number.isFinite(value) && value > 0;
const fields = (row, keys, validate = isText) => Boolean(row) && keys.every((key) => validate(row[key]));
const rows = (value, max, validate) => Array.isArray(value) && value.length > 0 && value.length <= max && value.every(validate);
const unique = (list) => new Set(list).size === list.length;
const publicLink = (value) => isText(value) && /^(?:https?:\/\/[^\s]+|\/(?![\/\\])[^\s]*)$/i.test(value);

export function validateResearch(data) {
  if (data?.schema !== 1 || !isText(data.updated)) throw new Error('研究 JSON 的版本或日期字段不匹配。');
  if (!rows(data.sources,2000,(r)=>fields(r,['id','title','type','notes']) && publicLink(r.url)) ||
      !unique(data.sources.map((r)=>r.id))) throw new Error('来源索引无效或包含重复 ID。');
  const sourceIds = new Set(data.sources.map((r)=>r.id));
  if (!rows(data.observations,3000,(r)=>fields(r,['code','region','age','metric','unit','denominator','scope','source','crosscheck'])
      && Number.isInteger(r.year) && nonnegative(r.value) && sourceIds.has(r.source) &&
      (!r.crosscheck || sourceIds.has(r.crosscheck)))) throw new Error('调查记录的统计字段或来源 ID 无效。');
  if (!rows(data.people,600,(r)=>fields(r,['name','en','field','kind','quantity','year','detail']) &&
      (r.annual === undefined || nonnegative(r.annual)) &&
      (!r.bks || /^bks-\d+$/.test(r.bks)) &&
      rows(r.links,20,(pair)=>Array.isArray(pair) && pair.length===2 && isText(pair[0]) && publicLink(pair[1])))) {
    throw new Error('人物记录或链接无效。');
  }
  const scenarioFields = ['low','central','high'].flatMap((level)=>[level+'_books_per_year',level+'_length_factor']);
  if (!rows(data.legacyModel,500,(r)=>fields(r,['code','country','age_group']) &&
      fields(r,['years_to_20',...scenarioFields],nonnegative))) throw new Error('原情景模型字段无效。');
  const c = data.calibration?.summary;
  if (!fields(c,['n','standardZh','standardEn','conversionRatio'],positive) ||
      !fields(c.zh,['p25','p75'],positive) || !fields(c.ratio,['p25','p75'],positive) ||
      !rows(data.calibration.samples,2000,(r)=>fields(r,['id','title','scope','basis']) &&
      fields(r,['zhChars','enWords','ratio'],positive))) throw new Error('书长校准样本无效。');
  const shelf = data.shelf;
  if (!shelf || !rows(shelf.works,4000,(r)=>fields(r,['id','title','original','category','genre','status'])) ||
      !unique(shelf.works.map((r)=>r.id)) || shelf.total!==shelf.works.length ||
      !shelf.statuses || !shelf.categories || !Object.values(shelf.categories).every(nonnegative)) {
    throw new Error('书架快照无效。');
  }
  return data;
}
