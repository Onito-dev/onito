const uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export function allowedAdmin(method:string,segments:string[]){
 if(segments.some(p=>!p||p==='.'||p==='..'||/[\\/%?#\x00-\x20]/.test(p)))return false;
 const path=segments.join('/');
 if(path==='studio/workspace'||path==='studio/games')return method==='GET';
 if(path==='studio/profile')return method==='PUT';
 if(new RegExp('^studio/profile/'+uuid+'$','i').test(path))return method==='PUT';
 if(path==='studio/posts')return method==='POST';
 if(path==='studio/playlists')return method==='GET'||method==='PUT';
 if(new RegExp('^studio/(?:posts|playlists)/'+uuid+'$','i').test(path))return method==='DELETE';
 if(/^studio\/games\/[a-z0-9-]{1,80}\/editions$/.test(path))return method==='GET';
 if(new RegExp('^creators/(?:approval|comments)/'+uuid+'$','i').test(path))return method==='PUT';
 if(path==='creators/queue')return method==='GET';
 if(/^creators\/game-comments\/[a-z0-9-]{1,80}$/.test(path))return method==='GET';
 if(path==='creators/teams')return method==='GET'||method==='POST';
 if(new RegExp('^creators/posts/'+uuid+'$','i').test(path))return method==='PATCH';
 if(new RegExp('^creators/(?:'+uuid+'/trusted|teams/'+uuid+'(?:/members/'+uuid+')?)$','i').test(path))return method==='PUT';
 if(path==='rewards/manage')return method==='GET'||method==='POST';
 if(path==='rewards/manage/publishers')return method==='GET';
 if(new RegExp(`^rewards/manage/${uuid}$`,'i').test(path))return method==='PATCH';
 if(path==='games/bgg-catalog')return method==='GET';
 if(path==='bgg'||path==='bgg/metrics'||path==='bgg/world')return method==='GET';
 if(['bgg/schedule','bgg/config','bgg/batch','bgg/generate','bgg/publish','bgg/download','bgg/upload','games/import','games/import-image','games/cover-candidates','games/remove'].includes(path))return method==='POST';
 if(method==='GET'&&['dashboard','music','sessions','scoring','shelf','audit'].includes(path))return true;
 if(method==='GET'&&/^documents\/(game|article)$/.test(path))return true;
 if(new RegExp(`^documents/(game|article)/${uuid}$`,'i').test(path))return method==='GET'||method==='POST';
 if(method==='GET'&&new RegExp(`^documents/(game|article)/${uuid}/history$`,'i').test(path))return true;
 if(method==='DELETE'&&new RegExp(`^games/${uuid}$`,'i').test(path))return true;
 if(method==='POST'&&new RegExp(`^games/${uuid}/links$`,'i').test(path))return true;
 if(method==='GET'&&new RegExp(`^games/${uuid}/edition-reviews$`,'i').test(path))return true;
 if(method==='PATCH'&&new RegExp(`^games/${uuid}/edition-reviews/${uuid}/${uuid}$`,'i').test(path))return true;
 if(method==='PATCH'&&new RegExp(`^music/${uuid}$`,'i').test(path))return true;
 if(method==='POST'&&new RegExp(`^(music/${uuid}/moderate|sessions/${uuid}/close-invite)$`,'i').test(path))return true;
 if(method==='GET'&&new RegExp(`^music/${uuid}/audio$`,'i').test(path))return true;
 return method==='POST'&&/^scoring\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)&&segments[1].length<=80;
}
// Both the legacy HTTP proxy and the native shop admin use this mapping after allowedAdmin.
export function communityEndpoint(endpoint:string,query:URLSearchParams){
 if(endpoint==='documents/game'&&query.get('status')==='current')query.delete('status');
 if(endpoint.startsWith('rewards/'))return endpoint;
 if(endpoint==='studio/games')return 'community/public/documents/game';
 if(endpoint.startsWith('studio/games/'))return 'community/public/'+endpoint.slice('studio/'.length);
 if(endpoint.startsWith('studio/'))return 'community/creators/'+endpoint.slice('studio/'.length);
 return 'community/admin/'+endpoint;
}
export function adminQuery(input:URLSearchParams){
 const out=new URLSearchParams();for(const [key,value]of input){if(!['id','page','q','status','gameSlug','from','to','kind'].includes(key)||value.length>200||out.has(key))throw Error('فیلتر معتبر نیست.');out.set(key,value);}return out;
}
/** Bound actual bytes, including requests without Content-Length. */
export async function boundedBody(req:Request,limit:number):Promise<string|null>{
 const bytes=await boundedBytes(req,limit);
 return bytes===null?null:new TextDecoder().decode(bytes);
}
export async function boundedBytes(req:Request,limit:number):Promise<ArrayBuffer|null>{
 if(Number(req.headers.get('content-length'))>limit)return null;
 if(!req.body)return new ArrayBuffer(0);
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>limit){await reader.cancel();return null;}chunks.push(part.value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes.buffer;
}
