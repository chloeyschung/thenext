import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load} from './helpers.mjs';

test('plan schedule is optional Korean civil time, validates real calendar dates and never fabricates one',()=>{
 const {planInputSchema,planWhen,partitionPlans}=load('../src/lib/plans/input.ts');
 const parse=x=>planInputSchema.safeParse(x);
 assert.deepEqual(JSON.parse(JSON.stringify(parse({}).data)),{name:null,scheduledDate:null,scheduledTime:null});
 assert.equal(parse({name:'  저녁  ',scheduledDate:'2027-02-28',scheduledTime:'18:30'}).data.name,'저녁');
 for(const x of [{scheduledDate:'0000-01-01'},{scheduledDate:'2027-02-29'},{scheduledDate:'2026-13-01'},{scheduledTime:'18:30'},{scheduledDate:'2027-02-28',scheduledTime:'24:00'},{timezone:'UTC'},{creatorUserId:'spoof'},{name:'x'.repeat(101)}]) assert.equal(parse(x).success,false,JSON.stringify(x));
 assert.equal(planWhen({scheduledDate:null,scheduledTime:null}),'일시 미정');
 assert.equal(planWhen({scheduledDate:'2027-02-28',scheduledTime:null}),'2027년 2월 28일 시간 미정');
 assert.match(planWhen({scheduledDate:'2027-02-28',scheduledTime:'18:30:00'}),/18:30/);
 const groups=partitionPlans([{id:'future',scheduledDate:'2026-12-04'},{id:'past',scheduledDate:'2026-12-02'},{id:'today',scheduledDate:'2026-12-03'},{id:'none',scheduledDate:null}],new Date('2026-12-03T01:00:00Z'));
 assert.deepEqual(groups.upcoming.map(x=>x.id),['future','today']); assert.deepEqual(groups.past.map(x=>x.id),['past']); assert.deepEqual(groups.undated.map(x=>x.id),['none']);
 const timed=partitionPlans([{id:'earlier',scheduledDate:'2026-12-03',scheduledTime:'09:30:00'},{id:'later',scheduledDate:'2026-12-03',scheduledTime:'11:00:00'}],new Date('2026-12-03T01:00:00Z'));
 assert.deepEqual(timed.past.map(x=>x.id),['earlier']);assert.deepEqual(timed.upcoming.map(x=>x.id),['later']);
});
