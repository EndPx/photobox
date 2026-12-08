import app from '../dist/server/index.js';
import {neonDatabase} from '../apps/api/postgres/database.mjs';
import {cloudinaryPhotoAlbums} from '../apps/api/cloudinary.mjs';

const privateCashierHost = 'photobox-git-sand-3efaa7-muhammad-meidy-noor-al-barrys-projects.vercel.app';
const paymentMode = {production:'production',preview:'sandbox',development:'sandbox'}[process.env.VERCEL_ENV];

const env = {
  PHOTO_ALBUMS: cloudinaryPhotoAlbums(process.env),
  ALLOW_TEST_ADMIN: process.env.VERCEL_ENV === 'preview',
  PAYMENT_MODE: paymentMode,
  PHOTOBOX_ACCESS_CODES: process.env.PHOTOBOX_ACCESS_CODES,
  DB: neonDatabase(process.env.DATABASE_URL),
  ADMIN_USERNAME: process.env.ADMIN_USERNAME,
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
  MIDTRANS_SANDBOX_SERVER_KEY: paymentMode === 'sandbox' ? process.env.MIDTRANS_SANDBOX_SERVER_KEY : null,
  MIDTRANS_PRODUCTION_SERVER_KEY: paymentMode === 'production' ? process.env.MIDTRANS_PRODUCTION_SERVER_KEY : null,
};

export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/photobox') {
      const route = url.searchParams.get('photoboxRoute');
      if (!route || !/^[a-z0-9/-]+$/.test(route)) return new Response('Not found',{status:404});
      url.pathname = '/api/' + route;
      url.search = '';
      request = new Request(url,request);
    }
    // The short test password is only accepted behind Vercel Authentication.
    if (process.env.VERCEL_ENV === 'preview' && /^\/api\/cashier(?:\/|$)/.test(url.pathname) &&
        url.hostname !== privateCashierHost && url.hostname !== process.env.VERCEL_URL) {
      return Response.json({error:'Buka panel kasir melalui alamat privat.'},{
        status:403,headers:{'Cache-Control':'no-store'}
      });
    }
    return app.fetch(request,env);
  }
};
