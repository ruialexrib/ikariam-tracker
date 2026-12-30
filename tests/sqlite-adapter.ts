import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import type {Database,Statement} from '../apps/api/src/core.ts';
type V=string|number|null;
class Prepared implements Statement{
 values:V[]=[];
 constructor(private db:DatabaseSync,private sql:string){}
 bind(...values:V[]){this.values=values;return this}
 async first<T>(){return (this.db.prepare(this.sql).get(...this.values)??null) as T|null}
 async all<T>(){return {results:this.db.prepare(this.sql).all(...this.values) as T[]}}
 run(){const statement=this.db.prepare(this.sql);if(statement.columns().length)return {results:statement.all(...this.values),meta:{changes:0}};return {meta:{changes:Number(statement.run(...this.values).changes)}}}
}
export function localDatabase(path=':memory:'):Database{
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON');
 const migrations=new URL('../apps/api/migrations/',import.meta.url);
 for(const name of readdirSync(migrations).filter(name=>name.endsWith('.sql')).sort())db.exec(readFileSync(new URL(name,migrations),'utf8'));
 return {prepare:sql=>new Prepared(db,sql),async batch(statements){db.exec('BEGIN');try{const results=statements.map(s=>(s as Prepared).run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}}
}
