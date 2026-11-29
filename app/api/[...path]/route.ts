import {route,json,ApiError} from '../../../lib/bridge';
import {initializeDatabase} from '../../../lib/db';
import {authRoute} from '../../../lib/auth';
export const dynamic='force-dynamic';
export const runtime='nodejs';
async function handle(req:Request){try{const path=new URL(req.url).pathname;if(path.startsWith('/api/auth/'))return authRoute(req,path.split('/').pop()!);await initializeDatabase();return await route(req)}catch(e){return json({ok:false,error:e instanceof Error?e.message:'Request failed'},e instanceof ApiError?e.status:500)}}
export const GET=handle;
export const POST=handle;
