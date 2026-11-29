import nodemailer from 'nodemailer';

export function gmailPhotoSender(settings) {
  const sender = settings.GMAIL_SENDER?.trim();
  const password = settings.GMAIL_APP_PASSWORD?.replace(/\s/g,'');
  if (!/^[^@\s]+@gmail\.com$/i.test(sender || '') || !/^[a-z0-9]{16}$/i.test(password || '')) return null;

  const transport = nodemailer.createTransport({
    host:'smtp.gmail.com',
    port:465,
    secure:true,
    auth:{user:sender,pass:password},
    connectionTimeout:6000,
    greetingTimeout:5000,
    socketTimeout:12000,
    disableFileAccess:true,
    disableUrlAccess:true,
  });

  return async ({recipient,jpeg}) => {
    try {
      const result = await transport.sendMail({
        from:{name:'PhotoBox Simpang Samping Obor',address:sender},
        to:{address:recipient,name:''},
        subject:'Foto kamu dari Simpang Samping Obor',
        text:'Terima kasih sudah mampir. Hasil sesi PhotoBox kamu ada di lampiran JPG.',
        attachments:[{filename:'photobox-obor.jpg',content:Buffer.from(jpeg.buffer,jpeg.byteOffset,jpeg.byteLength),contentType:'image/jpeg'}],
        signal:AbortSignal.timeout(19000),
      });
      return result.accepted.length === 1 ? 'accepted' : 'failed';
    } catch (error) {
      const rejected = Number.isInteger(error.responseCode) && error.responseCode >= 400;
      return rejected || ['EDNS','EAUTH','ENOAUTH','ETLS','EENVELOPE'].includes(error.code) ? 'failed' : 'uncertain';
    }
  };
}
