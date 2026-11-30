import cloudinaryModule from 'cloudinary';

const cloudinary = cloudinaryModule.v2;

export function cloudinaryPhotoAlbums(settings) {
  const cloud_name = settings.CLOUDINARY_CLOUD_NAME?.trim();
  const api_key = settings.CLOUDINARY_API_KEY?.trim();
  const api_secret = settings.CLOUDINARY_API_SECRET?.trim();
  if (!/^[a-z0-9-]+$/i.test(cloud_name || '') || !api_key || !api_secret) return null;
  const options = {cloud_name,api_key,api_secret,secure:true};
  return {
    async upload(folder,files) {
      await Promise.allSettled(Object.entries(files).map(async ([name,file])=>{
        const parameters = {
          public_id:folder+'/'+name, type:'authenticated', overwrite:'true',
          timestamp:String(Math.floor(Date.now()/1000))
        };
        const body = new FormData();
        body.set('file',file,name+'.jpg');
        for (const [key,value] of Object.entries(parameters)) body.set(key,value);
        body.set('api_key',api_key);
        body.set('signature',cloudinary.utils.api_sign_request(parameters,api_secret));
        const response = await fetch('https://api.cloudinary.com/v1_1/'+cloud_name+'/image/upload',{
          method:'POST',body,signal:AbortSignal.timeout(16000)
        });
        if (!response.ok) throw new Error('Cloudinary upload rejected.');
        const result = await response.json();
        if (result.public_id !== parameters.public_id || result.type !== 'authenticated') throw new Error('Unexpected uploaded image.');
      })).then(results=>{
        if (results.some(result=>result.status === 'rejected')) throw new Error('Album upload was incomplete.');
      });
    },
    archive(folder,expiresAt) {
      return cloudinary.utils.download_folder(folder,{
        ...options,resource_type:'image',type:'authenticated',target_format:'zip',
        target_public_id:'photobox-'+folder.split('/').at(-1).slice(0,12),flatten_folders:true,
        expires_at:Math.floor(expiresAt/1000)
      });
    }
  };
}
