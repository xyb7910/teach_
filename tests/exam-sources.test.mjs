import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { computeExamAnalytics, computeExamScope, parseExamSources, DEFAULT_EMPTY_EXAM_PROFILE } from '../src/utils/examAnalytics.ts';

const roster = ['101','102','103'].map(student_id => ({student_id, student_name:'同名', class_id:'A'}));
const profiles = {'101':{...DEFAULT_EMPTY_EXAM_PROFILE,primaryLevel:'CSP-J',enrolledLevels:['GESP 3级']}};
const levels = ['GESP 3级','CSP-J'].map(name => ({name,targetRate:0.8}));
function sheet(id,levelName,rows) {
  return {id,levelName,name:id,targetRate:0.8,mode:'detailed',origin:'live',
    problems:[{id:'P1'}], summaryRecords:[],
    detailedRecords:rows.map(([uid,score])=>({uid,scores:[score],cheats:[false]}))};
}
const sheets=[
  sheet('a','GESP 3级',[['101',100],['102',null],['999',100]]),
  sheet('b','GESP 3级',[['103',100],['102',100]]),
  sheet('c','CSP-J',[['101',0],['101',30]]),
];
test('single project and source views isolate scores, enrollment and out-of-roster users',()=>{
  const scope=(project,id)=>computeExamScope(roster,sheets,profiles,{},levels,project,id);
  const overview=computeExamAnalytics(roster,sheets,profiles,{},levels);
  const first=overview.students.find(s=>s.student_id==='101');
  assert.equal(first.primaryLevel,'CSP-J');
  assert.equal(first.acRate,0);
  assert.equal(first.primaryProgress.totalScore,30);
  assert.equal(first.levelProgresses.length,2);
  const ges=scope('GESP 3级');
  const s=ges.students.find(s=>s.student_id==='101');
  assert.equal(s.acRate,1);
  assert.equal(s.totalProblems,1);
  assert.equal(s.stuckProblems.length,0);
  assert.equal(ges.meta.attainedCount,2);
  assert.equal(ges.meta.outOfRosterCount,1);
  assert.deepEqual(ges.levelStats[0].problemBottlenecks.map(p=>p.rosterCount),[2,2]);
  assert.equal(ges.students.find(s=>s.student_id==='102').acRate,0.5);
  assert.equal(scope('GESP 3级','b').students.length,2);
  assert.equal(scope('CSP-J').meta.outOfRosterCount,0);
  assert.equal(profiles['101'].primaryLevel,'CSP-J');
});
function workbook(rows) {
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'比赛');
  return new File([XLSX.write(wb,{type:'array',bookType:'xlsx'})],'赛事.xlsx');
}
test('split multi-project summary rows by project name without losing duplicate student IDs',async()=>{
  const sources=await parseExamSources(workbook([
    ['学生ID','姓名','比赛/考级名称','已AC题数','题单总题数','总分','通过率(%)','最近模拟分','薄弱点备注'],
    ['101','同名','GESP3级',16,20,1600,80,86,'递推'],
    ['101','同名','CSP-J',9,15,950,60,65,'模拟']
  ]),'other',levels);
  assert.deepEqual(sources.map(s=>s.levelName),['GESP 3级','CSP-J']);
  assert.deepEqual(sources.map(s=>s.summaryRecords[0].solved),[16,9]);
  assert.deepEqual(sources.map(s=>s.summaryRecords[0].totalProblems),[20,15]);
  assert.equal(sources[0].summaryRecords[0].mockScore,86);
  const data=computeExamScope(roster,[...sources,sheets[0]],profiles,{},levels,'GESP 3级');
  assert.equal(data.students.find(s=>s.student_id==='101').acRate,17/21);
});
test('split detailed rows by project and reject ambiguous rows',async()=>{
  const head=['学生ID','姓名','比赛项目','P1 购物优惠','P2 序列统计'];
  const sources=await parseExamSources(workbook([head,['101','同名','CSP-J',100,40],['101','同名','自定义赛',60,0]]),'other',levels);
  assert.deepEqual(sources.map(s=>s.detailedRecords[0].scores),[[100,40],[60,0]]);
  await assert.rejects(parseExamSources(workbook([head,['101','同名','',60,0]]),'other',levels),/缺少比赛项目/);
});
