import {randomUUID} from 'node:crypto';

export function nativeMediaStore({all, first, run}, vault) {
  const get = (site, actor, key) => first(
    'SELECT * FROM native_media WHERE site_id=? AND actor=? AND request_id=?',site,actor,key);
  return {
    nativeMedia: get,
    nativeMediaById: id => first('SELECT * FROM native_media WHERE id=?',id),
    async startNativeMedia(site, actor, key, manifest) {
      const now = Date.now();
      await run(`INSERT INTO native_media(id,site_id,actor,request_id,manifest,bytes,expires)
        SELECT ?,?,?,?,?,?,? WHERE (SELECT count(*) FROM native_media WHERE expires>? AND state IN ('receiving','sealed'))<24
        ON CONFLICT(site_id,actor,request_id) DO NOTHING`,
        randomUUID(),site,actor,key,JSON.stringify(manifest),manifest.size_bytes,now+1800000,now);
      return get(site,actor,key);
    },
    nativeMediaParts: id => all('SELECT part,sha256 FROM native_media_parts WHERE upload_id=? ORDER BY part',id),
    async appendNativeMedia(id, index, sha, bytes) {
      const result=await run(`INSERT INTO native_media_parts(upload_id,part,sha256,ciphertext)
        SELECT id,?,?,? FROM native_media WHERE id=? AND state='receiving' AND expires>?
        AND ?=(SELECT count(*) FROM native_media_parts WHERE upload_id=native_media.id)
        ON CONFLICT(upload_id,part) DO NOTHING`,index,sha,vault.encrypt(bytes.toString('base64')),id,Date.now(),index);
      return (result.meta?.changes ?? result.changes)>0;
    },
    async readNativeMedia(id) {
      const rows=await all(`SELECT p.ciphertext FROM native_media_parts p JOIN native_media m ON m.id=p.upload_id
        WHERE m.id=? AND m.expires>? AND m.state IN ('receiving','sealed') ORDER BY p.part`,id,Date.now());
      return Buffer.concat(rows.map(p=>Buffer.from(vault.decrypt(p.ciphertext),'base64')));
    },
    async sealNativeMedia(id) {
      return first(`UPDATE native_media SET state='sealed',expires=? WHERE id=? AND state='receiving' AND expires>? RETURNING id`,Date.now()+2100000,id,Date.now());
    },
    async endNativeMedia(id,state,expected) {
      const match=await first('UPDATE native_media SET state=?,expires=? WHERE id=? AND state=? RETURNING id',state,Date.now(),id,expected);
      if(match)await run('DELETE FROM native_media_parts WHERE upload_id=?',id);
      return !!match;
    },
    pruneNativeMedia: (now=Date.now()) => run(`DELETE FROM native_media_parts WHERE upload_id IN
      (SELECT DISTINCT p.upload_id FROM native_media_parts p JOIN native_media m ON m.id=p.upload_id WHERE m.expires<=?)`,now),
    sealMediaPreview: value => Buffer.from(vault.encrypt(value)).toString('base64url'),
    openMediaPreview: value => vault.decrypt(Buffer.from(value,'base64url').toString()),
  };
}
