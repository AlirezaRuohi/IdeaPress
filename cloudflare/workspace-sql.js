import initial from './migrations/0001_initial.sql';
import jobs from './migrations/0002_fleet_jobs.sql';
import platform from './migrations/0003_platform.sql';
import approval from './migrations/0004_approval_policy.sql';
import observability from './migrations/0005_operation_observability.sql';
import connections from './migrations/0006_connections.sql';
import images from './migrations/0007_chat_images.sql';
import nativeMedia from './migrations/0008_native_media.sql';

const migrations = [initial, jobs, platform, approval, observability, connections, images, nativeMedia];

export function workspaceDatabase(storage) {
  const { sql } = storage;
  // SQLite-backed Durable Objects enforce foreign keys natively. D1 migrations
  // contain a PRAGMA directive that the Durable Object SQL API does not accept.
  storage.transactionSync(() => {
    sql.exec('CREATE TABLE IF NOT EXISTS workspace_schema (id INTEGER PRIMARY KEY)');
    const version = sql.exec('SELECT COALESCE(MAX(id),0) AS id FROM workspace_schema').one().id;
    for (let index = version; index < migrations.length; index++) {
      sql.exec(migrations[index].replace(/^\s*PRAGMA foreign_keys\s*=\s*ON\s*;\s*$/gim, ''));
      sql.exec('INSERT INTO workspace_schema VALUES (?)', index + 1);
    }
  });

  function statement(text, bindings = []) {
    const execute = () => {
      const cursor = sql.exec(text, ...bindings);
      const results = cursor.toArray();
      const rows_written = cursor.rowsWritten;
      const rows_read = cursor.rowsRead;
      const changes = /^[\s]*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(text) ? sql.exec('SELECT changes() AS n').one().n : 0;
      return { success: true, results, meta: { changes, rows_read, rows_written, size_after: sql.databaseSize } };
    };
    return {
      bind: (...values) => statement(text, values),
      first: async () => execute().results[0] ?? null,
      all: async () => execute(),
      run: async () => execute(),
      execute
    };
  }

  return {
    prepare: statement,
    batch: async statements => storage.transactionSync(() => statements.map(item => item.execute()))
  };
}
