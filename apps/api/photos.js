const PHOTO_JPEG_MAX = 1400000;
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
  let bytes;
  if (type === 'image/jpeg') {
    bytes = await boundedBody(request,PHOTO_JPEG_MAX);
  } else if (type.startsWith('multipart/form-data;')) {
    // Older kiosk tabs still send a multipart request. Only keep their print sheet.
    const raw = await boundedBody(request,3900000);
    let form;
    try { form = await new Response(raw,{headers:{'Content-Type':type}}).formData(); }
    catch { throw new Problem(400,'Format unggahan tidak valid.'); }
    const sheets = form.getAll('lembar-cetak');
    if (sheets.length !== 1) throw new Problem(400,'Sertakan satu lembar cetak.');
    const [sheet] = sheets;
    if (typeof sheet === 'string' || sheet.type !== 'image/jpeg') throw new Problem(415,'Lembar cetak harus berupa JPG.');
    if (sheet.size > PHOTO_JPEG_MAX) throw new Problem(413,'File terlalu besar untuk QR. Hasil masih bisa dicetak.');
    bytes = new Uint8Array(await sheet.arrayBuffer());
  } else {
    throw new Problem(415,'Lembar cetak harus berupa JPG.');
  }
  if (bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255 || bytes.at(-2)!==255 || bytes.at(-1)!==217) throw new Problem(415,'File JPG tidak valid.');

  const fingerprint = hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
  const key = await hash(JSON.stringify([id,'print-jpg',fingerprint]));
  const publicId = 'photobox/'+order.mode+'/'+key+'/photobox';
  const ready = ()=>json({url:env.PHOTO_ALBUMS.download(publicId,expiresAt),expiresAt});
  let claimed = await env.DB.prepare(`WITH slots(slot) AS (VALUES (1),(2),(3))
    INSERT INTO photo_albums (album_key,order_id,slot,status,updated_at)
    SELECT ?,?,slots.slot,'uploading',? FROM slots
    WHERE NOT EXISTS (SELECT 1 FROM photo_albums WHERE order_id=? AND slot=slots.slot)
    ORDER BY slots.slot LIMIT 1 ON CONFLICT DO NOTHING`).bind(key,id,now,id).run();
  if (!claimed.meta.changes) {
    const existing = await env.DB.prepare('SELECT status FROM photo_albums WHERE album_key=? AND order_id=?').bind(key,id).first();
    if (!existing) throw new Problem(409,'Slot unduhan sesi ini sudah penuh atau sedang dipakai. Coba lagi atau pilih Cetak foto.');
    if (existing.status === 'ready') return ready();
    claimed = await env.DB.prepare(`UPDATE photo_albums SET status='uploading',updated_at=?,attempts=attempts+1
      WHERE album_key=? AND attempts<3 AND (status='failed' OR (status='uploading' AND updated_at<=?))`).bind(now,key,now-60000).run();
    if (!claimed.meta.changes) throw new Problem(409,'JPG sedang disiapkan atau batas percobaan tercapai. Hasil masih bisa dicetak.');
  }

  try { await env.PHOTO_ALBUMS.upload(publicId,new Blob([bytes],{type:'image/jpeg'})); }
  catch {
    await env.DB.prepare("UPDATE photo_albums SET status='failed',updated_at=? WHERE album_key=?").bind(Date.now(),key).run();
    throw new Problem(502,'JPG belum berhasil disiapkan. Coba lagi atau pilih Cetak foto.');
  }
  await env.DB.prepare("UPDATE photo_albums SET status='ready',updated_at=? WHERE album_key=?").bind(Date.now(),key).run();
  return ready();
}
