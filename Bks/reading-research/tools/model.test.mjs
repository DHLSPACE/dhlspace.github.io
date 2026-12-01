import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {convert,countText,csvString,legacyTotals,logFields,mergeRecords,normalizeRecord,
  parseCSV,presets,simulate,summarizeLog} from '../assets/model.mjs';
import {validateResearch} from '../assets/research.mjs';

const data = JSON.parse(readFileSync(new URL('../data/research.json',import.meta.url),'utf8'));
const c = data.calibration.summary;
const p = {age:20,end:30,month:1,goal:120,already:0,zhSpeed:300,enSpeed:130,english:0,
  course:90,courseHours:18,phase2:22,phase3:26,m2:90,m3:105,...presets.steady};

test('the 32 original scenario rows and book conversion retain their units',()=>{
  assert.equal(data.legacyModel.length,32);
  assert.equal(new Set(data.legacyModel.map((x)=>x.code)).size,8);
  const cn = legacyTotals(data.legacyModel,'18-20',false).find((x)=>x.name==='中国大陆');
  assert.deepEqual(cn,{name:'中国大陆',low:8,central:14,high:20});
  assert.equal(c.standardZh,220000);
  assert.equal(convert(100000,'en',c.conversionRatio).zh,156000);
  assert.deepEqual(countText("你好，世界！Don’t stop—state-of-the-art."), {han:4,words:3});
});

test('planner handles age phases, a partial opening year, language and distinct course time',()=>{
  const result = simulate(p,c,c.standardZh);
  assert.equal(result.rows.length,10);
  assert.equal(result.rows[0].hours,(210*44+280*8)*.85/60);
  assert.equal(result.rows[0].courseHours,66);
  assert.ok(result.rows[2].equivalents < result.rows[0].equivalents);
  assert.ok(result.rows[6].equivalents > result.rows[0].equivalents);
  assert.equal(simulate({...p,month:12},c,c.standardZh).rows[0].fraction,1/12);
  assert.equal(simulate({...p,english:100},c,c.standardZh).annual,(210*44+280*8)*.85*130/c.standardEn);
  assert.equal(simulate({...p,adherence:0},c,c.standardZh).minutesPerRegularDay,null);
  assert.throws(()=>simulate({...p,end:20},c,c.standardZh),/终点年龄/);
});

test('goal reversal deducts previously read books and leaves course budgets independent',()=>{
  const goal = 120;
  const result = simulate({...p,goal,already:20},c,c.standardZh);
  const rebuilt = simulate({...p,already:20,goal,weekly:result.minutesPerRegularDay*p.days},c,c.standardZh);
  assert.ok(Math.abs(rebuilt.cumulative-goal)<1e-9);
  assert.equal(rebuilt.courseTotal,result.courseTotal);
});

test('log CSV round-trip preserves punctuation, status, empty fields and date',()=>{
  const first = normalizeRecord({work:'bks-099',title:'书名，“测试” "A"',date:'2026-12-01',
    type:'extra',status:'done',unit:'zh',count:220000,minutes:500},()=> 'A');
  const rows = parseCSV(csvString(logFields,[logFields.map((key)=>first[key])]));
  assert.deepEqual(normalizeRecord(rows[0],()=> 'B'),first);
  assert.deepEqual(mergeRecords([first],[first]),[first]);
  assert.throws(()=>mergeRecords([first],[{...first,title:'冲突'}]),/ID/);
  assert.throws(()=>normalizeRecord({...first,date:'2026-02-30'},()=> 'B'),/日期/);
  assert.throws(()=>parseCSV('"title","date","type","status","unit"\n"bad entry'),/未闭合/);
  const totals = summarizeLog([first,{...first,id:'B',status:'reread'},{...first,id:'C',type:'course'}],c);
  assert.equal(totals.extra.done.size,1);
  assert.equal(totals.extra.equivalents,2);
  assert.equal(totals.course.equivalents,1);
});

test('Bks and external evidence have unique IDs, cited observations, and all four new entries',()=>{
  assert.equal(data.shelf.total,data.shelf.works.length);
  assert.equal(data.shelf.works.find((x)=>x.id==='bks-014').status,'已读');
  const works = new Set(data.shelf.works.map((x)=>x.id));
  for (const id of ['bks-098','bks-099','bks-100','bks-101']) assert.ok(works.has(id));
  const sources = new Set(data.sources.map((x)=>x.id));
  for (const row of data.observations) {
    assert.ok(sources.has(row.source));
    assert.ok(!row.crosscheck || sources.has(row.crosscheck));
  }
});

test('research snapshot round-trips and validates sources before local import',()=>{
  assert.equal(validateResearch(JSON.parse(JSON.stringify(data))).observations.length,data.observations.length);
  const invalid = structuredClone(data);
  invalid.people[0].links[0][1] = 'javascript:alert(1)';
  assert.throws(()=>validateResearch(invalid),/人物记录/);
  invalid.people = data.people;
  invalid.observations[0].source = 'missing';
  assert.throws(()=>validateResearch(invalid),/来源 ID/);
});
