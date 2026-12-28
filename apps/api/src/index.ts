import {Hono} from 'hono';
import {handle,type Env} from './core.ts';
const app=new Hono<{Bindings:Env}>();
app.all('/api/v1/*',c=>handle(c.req.raw,c.env));
export default app;
