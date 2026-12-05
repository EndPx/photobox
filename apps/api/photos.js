const PHOTO_ALBUM_MAX = 3900000;
const PHOTO_LIFETIME = 24 * 60 * 60 * 1000;

async function boundedBody(request, limit) {
  if (Number(request.headers.get('Content-Length')) > limit) throw new Problem(413,'Permintaan terlalu besar.');
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Problem(413,'Permintaan terlalu besar.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

const ALBUM_POSES = ['pose-1','pose-2','pose-3','pose-4'];
const ALBUM_SHEET = 'lembar-cetak';

async function photoAlbum(request, env) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new Problem(403,'Permintaan harus berasal dari PhotoBox.');
  if (!env.PHOTO_ALBUMS) throw new Problem(503,'QR unduhan belum siap. Hasil masih bisa dicetak.');
  const id = request.headers.get('X-Photo-Session');
  const order = await getOrder(env.DB,id);
  const now = Date.now();
  const expiresAt = order?.paid_at + PHOTO_LIFETIME;
  if (!order?.paid_at || order.is_trial || expiresAt <= now || !['paid','completed'].includes(order.status) ||
      (env.PAYMENT_MODE && order.mode !== env.PAYMENT_MODE)) throw new Problem(403,'Sesi foto belum dibayar atau sudah berakhir.');

  const type = request.headers.get('Content-Type') || '';
  if (!type.startsWith('multipart/form-data;')) throw new Problem(415,'Album harus berisi file JPG.');
  const raw = await boundedBody(request,PHOTO_ALBUM_MAX);
  let form;
  try { form = await new Response(raw,{headers:{'Content-Type':type}}).formData(); }
  catch { throw new Problem(400,'Format album tidak valid.'); }
  const poseTotal = [...form.keys()].length - 1;
  // An older kiosk tab can still finish a three-pose session after deployment.
  if (poseTotal !== 3 && poseTotal !== 4) throw new Problem(400,'Sertakan semua pose dan satu lembar cetak.');
  const names = [...ALBUM_POSES.slice(0,poseTotal),ALBUM_SHEET];
  if (names.some(name=>form.getAll(name).length!==1)) throw new Problem(400,'Sertakan semua pose dan satu lembar cetak.');
  const poseLimit = poseTotal === 4 ? 600000 : 800000;
  const files = {};
  const fingerprints = [];
  for (const name of names) {
    const file = form.get(name);
    if (typeof file === 'string' || file.type !== 'image/jpeg') throw new Problem(415,'Semua file harus berupa JPG.');
    if (file.size > (name===ALBUM_SHEET ? 1400000 : poseLimit)) throw new Problem(413,'File album terlalu besar untuk QR. Hasil masih bisa dicetak.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255 || bytes.at(-2)!==255 || bytes.at(-1)!==217) throw new Problem(415,'File JPG tidak valid.');
    files[name]=file;
    fingerprints.push(hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))));
  }

  const key = await hash(JSON.stringify([id,...fingerprints]));
  const folder = 'photobox/'+order.mode+'/'+key;
  const ready = ()=>json({url:env.PHOTO_ALBUMS.archive(folder,expiresAt),expiresAt});
  let claimed = await env.DB.prepare(`WITH slots(slot) AS (VALUES (1),(2),(3))
    INSERT INTO photo_albums (album_key,order_id,slot,status,updated_at)
    SELECT ?,?,slots.slot,'uploading',? FROM slots
    WHERE NOT EXISTS (SELECT 1 FROM photo_albums WHERE order_id=? AND slot=slots.slot)
    ORDER BY slots.slot LIMIT 1 ON CONFLICT DO NOTHING`).bind(key,id,now,id).run();
  if (!claimed.meta.changes) {
    const existing = await env.DB.prepare('SELECT status FROM photo_albums WHERE album_key=? AND order_id=?').bind(key,id).first();
    if (!existing) throw new Problem(409,'Slot album sesi ini sudah penuh atau sedang dipakai. Coba lagi atau pilih Cetak foto.');
    if (existing.status === 'ready') return ready();
    claimed = await env.DB.prepare(`UPDATE photo_albums SET status='uploading',updated_at=?,attempts=attempts+1
      WHERE album_key=? AND attempts<3 AND (status='failed' OR (status='uploading' AND updated_at<=?))`).bind(now,key,now-60000).run();
    if (!claimed.meta.changes) throw new Problem(409,'Album sedang disiapkan atau batas percobaan tercapai. Hasil masih bisa dicetak.');
  }

  try { await env.PHOTO_ALBUMS.upload(folder,files); }
  catch {
    await env.DB.prepare("UPDATE photo_albums SET status='failed',updated_at=? WHERE album_key=?").bind(Date.now(),key).run();
    throw new Problem(502,'Album belum berhasil dibuat. Coba lagi atau pilih Cetak foto.');
  }
  await env.DB.prepare("UPDATE photo_albums SET status='ready',updated_at=? WHERE album_key=?").bind(Date.now(),key).run();
  return ready();
}
