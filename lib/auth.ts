import {createHmac,createHash,timingSafeEqual,scryptSync,randomBytes} from 'node:crypto';
import {database as db,initializeDatabase} from './db';
const cookieName='uplink_session';
function secret(){const value=process.env.UPLINK_ADMIN_PASSWORD;if(!value||value.length<16)throw new Error('Set UPLINK_ADMIN_PASSWORD to a password of at least 16 characters.');return process.env.UPLINK_SESSION_SECRET||value;}
function digest(value:string){return createHash('sha256').update(value).digest()}
export function passwordMatches(value:string){secret();return timingSafeEqual(digest(value),digest(process.env.UPLINK_ADMIN_PASSWORD!))}
const hashPassword=(password:string)=>{const salt=randomBytes(16).toString('hex');return salt+'$'+scryptSync(password,salt,64).toString('hex')};
function passwordCorrect(password:string,stored:string){const [salt,hash]=stored.split('$');if(!salt||!hash)return false;const expected=Buffer.from(hash,'hex');const actual=scryptSync(password,salt,64);return expected.length===actual.length&&timingSafeEqual(expected,actual)}
const bareHost=(host:string)=>host.split(',')[0].trim().replace(/:\d+$/,'').toLowerCase();
export function trustedHosts(req:Request):string[]{
 const hosts=new Set<string>();
 try{hosts.add(bareHost(new URL(req.url).host))}catch{}
 const host=req.headers.get('host');if(host)hosts.add(bareHost(host));
 const xfhost=req.headers.get('x-forwarded-host');if(xfhost)hosts.add(bareHost(xfhost));
 const abc=req.headers.get('abc');if(abc&&/^[a-z0-9][a-z0-9.-]*$/i.test(abc))hosts.add((abc+'.space-z.ai').toLowerCase());
 return [...hosts];
}
export function originAllowed(req:Request):boolean{
 const origin=req.headers.get('origin');
 if(!origin)return true;
 try{return trustedHosts(req).includes(bareHost(new URL(origin).host))}catch{return false}
}
export function publicBaseUrl(req:Request):string{
 const url=new URL(req.url);
 const abc=req.headers.get('abc');
 if(abc&&/^[a-z0-9][a-z0-9.-]*$/i.test(abc))return 'https://'+abc+'.space-z.ai';
 const origin=req.headers.get('origin');
 if(origin&&originAllowed(req))return new URL(origin).origin;
 const referer=req.headers.get('referer');
 if(referer){try{const r=new URL(referer);if(originAllowed(req)&&trustedHosts(req).includes(bareHost(r.host)))return r.origin}catch{}}
 const xfhost=req.headers.get('x-forwarded-host');
 const proto=(req.headers.get('x-forwarded-proto')||'http').split(',')[0].trim();
 if(xfhost)return proto+'://'+xfhost.split(',')[0].trim();
 const host=req.headers.get('host');
 if(host)return proto+'://'+host;
 return url.origin;
}
export function createSession(owner='owner'){const payload=Buffer.from(JSON.stringify({owner,expires:Date.now()+7*86400000})).toString('base64url');return payload+'.'+createHmac('sha256',secret()).update(payload).digest('base64url')}
export function sessionOwner(req:Request):string|null {
 const raw=req.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(!raw)return null;
 try{const [payload,signature,...extra]=raw.split('.');if(extra.length||!payload||!signature)return null;const expected=createHmac('sha256',secret()).update(payload).digest();const actual=Buffer.from(signature,'base64url');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;const data=JSON.parse(Buffer.from(payload,'base64url').toString());return typeof data.owner==='string'&&data.expires>Date.now()?data.owner:null}catch{return null}
}
const attempts=new Map<string,{count:number;until:number}>();
const validUsername=(v:unknown):string|null=>{if(typeof v!=='string')return null;const u=v.trim().toLowerCase();return /^[a-z0-9_.-]{3,32}$/.test(u)&&u!=='owner'?u:null};
export async function authRoute(req:Request,action:string){
 const secure=new URL(req.url).protocol==='https:'?'; Secure':'';
 if(req.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
 if(!originAllowed(req))return Response.json({error:'Cross-origin login is not allowed'},{status:403});
 if(action==='logout')return Response.json({ok:true},{headers:{'Set-Cookie':cookieName+'=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'+secure,'Cache-Control':'no-store'}});
 if(action!=='login'&&action!=='signup')return Response.json({error:'Not found'},{status:404});
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';const previous=attempts.get(ip);if(previous&&previous.until>Date.now()&&previous.count>=10)return Response.json({error:'Too many attempts. Try again in a minute.'},{status:429});
 const value=previous&&previous.until>Date.now()?previous:{count:0,until:Date.now()+60000};value.count++;attempts.set(ip,value);if(attempts.size>1000)for(const [k,v]of attempts)if(v.until<Date.now())attempts.delete(k);
 try{
  const raw=await req.text();if(raw.length>4096)return Response.json({error:'Request too large'},{status:413});let input;try{input=JSON.parse(raw)}catch{return Response.json({error:'Invalid JSON'},{status:400})}
  if(typeof input.password!=='string'||input.password.length<1)return Response.json({error:'Incorrect password'},{status:401});
  if(input.password.length>180)return Response.json({error:'Password is too long'},{status:400});
  await initializeDatabase();
  const username=typeof input.username==='string'?validUsername(input.username):null;
  if(action==='signup'){
   if(!username)return Response.json({error:'Username must be 3-32 letters, numbers, dots, dashes or underscores.'},{status:400});
   if(input.password.length<8)return Response.json({error:'Password must be at least 8 characters.'},{status:400});
   const taken=await db.prepare('SELECT id FROM users WHERE username=?').bind(username).first();
   if(taken)return Response.json({error:'Username is taken.'},{status:409});
   await db.prepare('INSERT INTO users (id,username,password_hash,created_at) VALUES (?,?,?,?)').bind(crypto.randomUUID(),username,hashPassword(input.password),Date.now()).run();
   attempts.delete(ip);return Response.json({ok:true},{headers:{'Set-Cookie':cookieName+'='+createSession(username)+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+secure,'Cache-Control':'no-store'}});
  }
  if(username){
   const user=await db.prepare('SELECT * FROM users WHERE username=?').bind(username).first<any>();
   if(!user||!passwordCorrect(input.password,user.password_hash))return Response.json({error:'Incorrect username or password.'},{status:401});
   attempts.delete(ip);return Response.json({ok:true},{headers:{'Set-Cookie':cookieName+'='+createSession(username)+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+secure,'Cache-Control':'no-store'}});
  }
  if(!passwordMatches(input.password))return Response.json({error:'Incorrect password'},{status:401});
  attempts.delete(ip);return Response.json({ok:true},{headers:{'Set-Cookie':cookieName+'='+createSession()+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800'+secure,'Cache-Control':'no-store'}});
 }catch(e){return Response.json({error:(e as Error).message},{status:503})}
}
