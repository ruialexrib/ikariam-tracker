import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import type {Database,Statement} from '../apps/api/src/core.ts';
type V=string|number|null;
class Prepared implements Statement{
 values:V[]=[];
 constructor(private db:DatabaseSync,private sql:string){}
 bind(...values:V[]){this.values=values;return this}
 async first<T>(){return (this.db.prepare(this.sql).get(...this.values)??null) as T|null}
 async all<T>(){return {results:this.db.prepare(this.sql).all(...this.values) as T[]}}
 run(){return {meta:{changes:Number(this.db.prepare(this.sql).run(...this.values).changes)}}}
}
export function localDatabase(path=':memory:'):Database{
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON');
 db.exec(readFileSync(new URL('../apps/api/migrations/0001_initial.sql',import.meta.url),'utf8'));
 return {prepare:sql=>new Prepared(db,sql),async batch(statements){db.exec('BEGIN');try{const results=statements.map(s=>(s as Prepared).run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}}
}
