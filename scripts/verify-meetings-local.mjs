// Actual production ORM/store exercised in a credential-free PostgreSQL engine.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { createMeetingStore } from '../src/lib/meetings/store.ts';
import { protectedResults } from '../src/lib/protections/results.ts';
import { load } from '../tests/helpers.mjs';
const modulePath=process.env.PGLITE_MODULE;
if(modulePath)registerHooks({resolve(specifier,context,nextResolve){return nextResolve(specifier==='@electric-sql/pglite'?modulePath:specifier,context);}});
const {PGlite}=await import('@electric-sql/pglite');
const {drizzle}=await import('drizzle-orm/pglite');
const pg=new PGlite();const database=drizzle(pg);const meetings=createMeetingStore(database);
let assertions=0;const check=(value,message)=>{assert.ok(value,message);assertions++;};
try{
 await pg.exec(`CREATE TABLE rooms(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),slug varchar(12) UNIQUE NOT NULL,name varchar(100),created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE participants(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),room_id uuid NOT NULL REFERENCES rooms(id),name varchar(50) NOT NULL,address_label varchar(200) NOT NULL,lat float8 NOT NULL,lng float8 NOT NULL,transport_mode varchar(10) NOT NULL,home_address_label varchar(200),home_lat float8,home_lng float8,return_transport_mode varchar(10),created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE room_memberships(user_id text NOT NULL,room_id uuid NOT NULL REFERENCES rooms(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,room_id));`);
 await pg.exec(readFileSync(new URL('./protections.sql',import.meta.url),'utf8'));
 await pg.exec(readFileSync(new URL('./saved-results.sql',import.meta.url),'utf8'));
 const room=await meetings.create('대학원 스터디','owner');
 let list=await meetings.list('owner');check(list.length===1,'create history');check(list[0].updatedAt.toISOString()===room.createdAt.toISOString(),'creation date is real');
 await pg.query("UPDATE rooms SET created_at='2020-01-01' WHERE id=$1",[room.id]);
 list=await meetings.list('owner');check(list[0].updatedAt.toISOString()==='2020-01-01T00:00:00.000Z','legacy creation time fallback, no render time');
 const participant=await meetings.join({roomId:room.id,name:'검증',addressLabel:'오프라인',lat:37,lng:127,transportMode:'car'},'owner');
 list=await meetings.list('owner');check(list[0].updatedAt.toISOString()===participant.createdAt.toISOString(),'join bumps using persisted timestamp in same transaction');check(list[0].participantCount===1,'participant count');
 const afterJoin=list[0].updatedAt.toISOString();
 await meetings.list('owner');check((await meetings.list('owner'))[0].updatedAt.toISOString()===afterJoin,'reads never bump');
 const sql=async(parts,...values)=>{const query=parts.reduce((text,part,i)=>text+(i?'$'+i:'')+part,'');const result=await pg.query(query,values);return {rows:result.rows,rowCount:result.rows.length};};
 const {protectionStore:store}=load('../src/lib/protections/store.ts',{'server-only':{},'@vercel/postgres':{sql}},{process});
 await new Promise(resolve=>setTimeout(resolve,5));
 const computed=await protectedResults(room.id,[],{store,compute:async()=>[]});check(computed.status==='ready','successful offline calculation');
 list=await meetings.list('owner');check(list[0].updatedAt.toISOString()===computed.computedAt,'successful publish bumps real update');check(list[0].updatedAt.toISOString()>afterJoin,'update advances');
 await protectedResults(room.id,[],{store,recalculate:true,compute:async()=>{throw Error('offline');}});
 check((await meetings.list('owner'))[0].updatedAt.toISOString()===computed.computedAt,'failed calculation does not bump');
 await protectedResults(room.id,[],{store,compute:async()=>{assert.fail('saved result must not compute');}});
 check((await meetings.list('owner'))[0].updatedAt.toISOString()===computed.computedAt,'saved lookup does not bump');
 const foreign=await meetings.create('비공개 다른 계정','other');check((await meetings.list('owner')).every(r=>r.slug!==foreign.slug),'account isolation');
 // Full list, beyond the common 20/50 truncation boundaries; deterministic tied order.
 for(let i=0;i<60;i++)await pg.query("WITH added AS (INSERT INTO rooms(slug,name,created_at) VALUES($1,$2,'2025-01-01') RETURNING id) INSERT INTO room_memberships(user_id,room_id) SELECT 'owner',id FROM added",['qa'+String(i).padStart(6,'0'),'목록 '+i]);
 list=await meetings.list('owner');check(list.length===61,'all account rooms returned without truncation');check(list[0].slug===room.slug,'actual latest update first');
 assert.deepEqual(list.slice(1).map(r=>r.slug),list.slice(1).map(r=>r.slug).sort());assertions++;
 check((await meetings.list('other')).length===1,'owner-specific full lists');
 console.log(JSON.stringify({engine:'PGlite PostgreSQL with production Drizzle store',assertions,accountRooms:list.length,providerRequests:0,productionDBAccess:false}));
}finally{await pg.close();}
