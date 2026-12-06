export function configFromEnv(env=process.env) {
  const publicUrl=(env.PUBLIC_URL || 'http://localhost:3100').replace(/\/$/,'');const u=new URL(publicUrl);
  if(u.pathname!=='/' || u.search || u.hash || u.username || u.password || !(u.protocol==='https:' || (u.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw new Error('PUBLIC_URL must be an HTTPS origin (HTTP loopback is allowed)');
  if(!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length<16 || !env.MCP_TOKEN || env.MCP_TOKEN.length<32)throw new Error('Run npm run setup to generate secrets first');
  return {publicUrl,port:Number(env.PORT || 3100),host:env.HOST || '127.0.0.1',directory:env.DATA_DIR || './data',key:env.ENCRYPTION_KEY,adminPassword:env.ADMIN_PASSWORD,mcpToken:env.MCP_TOKEN,allowedHosts:(env.WP_ALLOWED_HOSTS || '').split(',').map(x=>x.trim()).filter(Boolean),analysis:{pagespeedKey:env.PAGESPEED_API_KEY,cloudflareAccountId:env.BROWSER_ACCOUNT_ID,browserToken:env.BROWSER_API_TOKEN,unsplashKey:env.UNSPLASH_ACCESS_KEY},quotaEnv:env,openaiKey:env.OPENAI_API_KEY,model:env.OPENAI_MODEL || 'gpt-4.1-mini'};
}
