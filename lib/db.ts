import {mkdirSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {schemaSql} from './db-schema.mjs';
type Driver={exec:(sql:string)=>unknown;prepare:(sql:string)=>{get:(...args:any[])=>any;all:(...args:any[])=>any[];run:(...args:any[])=>any}};
let driver:Driver|undefined;
let initializing:Promise<void>|undefined;
export async function initializeDatabase(){
 if(driver)return;
 if(initializing)return initializing;
 initializing=(async()=>{
  const path=process.env.UPLINK_DB_PATH||'./data/uplink.sqlite';if(path!==':memory:')mkdirSync(dirname(resolve(path)),{recursive:true});
  const builtin=(process.versions as any).bun?'bun:sqlite':'node:sqlite';
  const sqlite=await import(/* webpackIgnore: true */builtin);
  const connection:Driver=(process.versions as any).bun?new sqlite.Database(path,{create:true}):new sqlite.DatabaseSync(path);
  connection.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');connection.exec(schemaSql);driver=connection;
 })();
 try{await initializing}catch(e){initializing=undefined;throw e}
}
class Statement {
 constructor(private sql:string,private args:any[]=[]){ }
 bind(...args:any[]){return new Statement(this.sql,args)}
 execute(method:'get'|'all'|'run'){if(!driver)throw new Error('Database has not been initialized');return driver.prepare(this.sql)[method](...this.args)}
 async first<T=Record<string,any>>():Promise<T|null>{return this.execute('get')||null}
 async all<T=Record<string,any>>():Promise<{results:T[]}>{return {results:this.execute('all')}}
 async run(){return {success:true,meta:this.execute('run')}}
}
export const database={prepare(sql:string){return new Statement(sql)},async batch(statements:Statement[]){if(!driver)throw new Error('Database has not been initialized');driver.exec('BEGIN IMMEDIATE');try{const result=statements.map(s=>({success:true,meta:s.execute('run')}));driver.exec('COMMIT');return result}catch(e){driver.exec('ROLLBACK');throw e}}};
