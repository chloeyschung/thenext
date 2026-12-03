// Parent release operator only; never invoked by tests/builds or page rendering.
import {createPool} from '@vercel/postgres';
import {upgradePlans} from './plan-migration.mjs';
const args=process.argv.slice(2);
if(args.some(x=>!['--check','--apply'].includes(x)))throw Error('Use --check, no flags (transaction rollback), or --apply');
if(!args.includes('--check')&&process.env.ALLOW_PLAN_SCHEMA!=='1')throw Error('Explicit additive schema opt-in ALLOW_PLAN_SCHEMA=1 required');
if(args.includes('--apply')&&!process.env.PLAN_SCHEMA_BACKUP)throw Error('Private absolute PLAN_SCHEMA_BACKUP path required');
const pool=createPool({connectionString:process.env.POSTGRES_URL});
let client;
try{
 client=await pool.connect();
 if(args.includes('--check')){
  const tables=(await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('rooms','participants','room_memberships','plans','legacy_room_plans','saved_calculation_results') ORDER BY table_name")).rows;
  const columns=(await client.query("SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND ((table_name='plans') OR (table_name='participants' AND column_name='plan_id') OR (table_name='saved_calculation_results' AND column_name='options')) ORDER BY table_name,ordinal_position")).rows;
  console.log(JSON.stringify({readOnly:true,tables,columns,providerRequests:0}));
 }else console.log(JSON.stringify(await upgradePlans(client,{commit:args.includes('--apply'),backupFile:process.env.PLAN_SCHEMA_BACKUP})));
}catch(error){console.error(JSON.stringify({failed:true,kind:typeof error?.code==='string'?error.code:error?.name??'Error',detailsOmitted:true}));process.exitCode=1;}
finally{client?.release();await pool.end();}
