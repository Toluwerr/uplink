import {readFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const path=process.env.UPLINK_DB_PATH||'./data/uplink.sqlite';if(path!==':memory:')mkdirSync(dirname(resolve(path)),{recursive:true});
const sql=JSON.parse(readFileSync('lib/db-schema.ts','utf8').replace(/^export const schemaSql = /,'').trim().replace(/;$/,''));
const builtin=process.versions.bun?'bun:sqlite':'node:sqlite';const sqlite=await import(builtin);const db=process.versions.bun?new sqlite.Database(path,{create:true}):new sqlite.DatabaseSync(path);db.exec(sql);db.close();console.log('Uplink database initialized.');
