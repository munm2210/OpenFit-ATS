import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
export function openDatabase(path, retentionDays) {
  if(path!==':memory:') mkdirSync(dirname(path),{recursive:true,mode:0o700});
  const db=new DatabaseSync(path);
  db.exec('PRAGMA secure_delete=ON;');
  if(db.prepare('PRAGMA user_version').get().user_version===0) {
    db.exec('BEGIN; CREATE TABLE assessments (id TEXT PRIMARY KEY, created INTEGER NOT NULL, title TEXT NOT NULL, report TEXT NOT NULL) STRICT; CREATE INDEX assessments_created ON assessments(created); PRAGMA user_version=1; COMMIT;');
  }
  const prune=db.prepare('DELETE FROM assessments WHERE created < ?');
  const cleanup=()=>prune.run(Date.now()-retentionDays*86_400_000);
  cleanup();
  return {
    cleanup,
    save(title,report) {
      cleanup();
      const id=randomUUID();
      db.prepare('INSERT INTO assessments VALUES (?,?,?,?)').run(id,Date.now(),title,JSON.stringify(report));
      return id;
    },
    list() {
      cleanup();
      return db.prepare('SELECT id,created,title,CAST(json_extract(report,\'$.overall\') AS INTEGER) AS score FROM assessments ORDER BY created DESC LIMIT 200').all();
    },
    get(id) {
      cleanup();
      const row=db.prepare('SELECT title,report FROM assessments WHERE id=?').get(id);
      return row && {title:row.title,report:JSON.parse(row.report)};
    },
    delete(id) {return db.prepare('DELETE FROM assessments WHERE id=?').run(id).changes>0;},
    clear() {db.exec('DELETE FROM assessments');},
    close() {db.close();}
  };
}
