const PHOTO_MAX = 2500000;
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

async function jpegBody(request) {
  if (request.headers.get('Content-Type') !== 'image/jpeg') throw new Problem(415,'Unggah hasil foto dalam format JPG.');
  const bytes = await boundedBody(request,PHOTO_MAX);
  const size = bytes.byteLength;
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff ||
      bytes[size-2] !== 0xff || bytes[size-1] !== 0xd9) throw new Problem(415,'File JPG tidak valid.');
  return bytes;
}

function recipientAddress(value) {
  const address = value?.trim() || '';
  const at = address.lastIndexOf('@');
  const local = address.slice(0,at);
  const domain = address.slice(at+1).toLowerCase();
  if (at < 1 || address.length > 254 || local.length > 64 ||
      !/^[a-z0-9!#$%&'*+\/=?^_`{|}~.-]+$/i.test(local) ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..') ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(domain)) {
    throw new Problem(400,'Periksa kembali alamat email.');
  }
  return local + '@' + domain;
}

async function emailPhoto(request, env) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new Problem(403,'Permintaan harus berasal dari Photobox.');
  if (!env.PHOTO_EMAIL) throw new Problem(503,'Pengiriman email belum aktif. Gunakan Unduh JPG.');
  const recipient = recipientAddress(request.headers.get('X-Photo-Recipient'));
  const id = request.headers.get('X-Photo-Session');
  if (!/^[a-f0-9]{64}$/.test(id || '')) throw new Problem(400,'Sesi foto tidak valid.');
  const jpeg = await jpegBody(request);
  const now = Date.now();
  const recipientDigest = await hash('photobox-email:' + id + ':' + recipient);
  const claim = await env.DB.prepare(`INSERT INTO photo_email_deliveries (order_id,recipient_digest,status,attempts,updated_at)
    SELECT ?,?,'sending',1,? WHERE EXISTS (
      SELECT 1 FROM orders WHERE id=? AND is_trial=0 AND status IN ('paid','completed') AND paid_at>? AND mode=COALESCE(?,mode)
    )
    ON CONFLICT(order_id) DO UPDATE SET recipient_digest=excluded.recipient_digest,
      status='sending', attempts=photo_email_deliveries.attempts+1, updated_at=excluded.updated_at
    WHERE photo_email_deliveries.status='failed' AND photo_email_deliveries.attempts<3
      AND photo_email_deliveries.updated_at <= ?
    RETURNING order_id`).bind(id,recipientDigest,now,id,now-PHOTO_LIFETIME,env.PAYMENT_MODE ?? null,now-5000).first();
  if (!claim) {
    const delivery = await env.DB.prepare('SELECT recipient_digest,status,attempts,updated_at FROM photo_email_deliveries WHERE order_id=?').bind(id).first();
    if (!delivery) throw new Problem(403,'Sesi foto sudah berakhir atau belum dibayar.');
    if (delivery.status === 'accepted' && sameDigest(delivery.recipient_digest,recipientDigest)) return json({status:'accepted'});
    if (delivery.status === 'sending' && now-delivery.updated_at < 30000) throw new Problem(409,'Email sedang dikirim. Tunggu sebentar.');
    if (delivery.status === 'failed' && delivery.attempts < 3 && now-delivery.updated_at < 5000) throw new Problem(429,'Tunggu sebentar sebelum mencoba lagi.');
    throw new Problem(409,'Pengiriman ulang tidak tersedia untuk sesi ini. Gunakan Unduh JPG.');
  }
  let outcome = 'uncertain';
  try { outcome = await env.PHOTO_EMAIL({recipient,jpeg}); }
  catch {}
  await env.DB.prepare('UPDATE photo_email_deliveries SET status=?, updated_at=? WHERE order_id=?')
    .bind(outcome,Date.now(),id).run();
  if (outcome === 'accepted') return json({status:'accepted'});
  if (outcome === 'failed') throw new Problem(502,'Email gagal dikirim. Periksa alamat, lalu coba lagi atau unduh JPG.');
  throw new Problem(502,'Status email belum bisa dipastikan. Cek inbox atau gunakan Unduh JPG.');
}
