import { mkdirSync, writeFileSync } from 'node:fs';
import { pluginArchive, pluginVersion } from '../server/plugin-package.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Never put credentials in the package. Probe this deployment before exporting.
const base = (process.env.PUBLIC_URL || '').replace(/\/$/,'');
const archive = pluginArchive(base, process.env.IDEAPRESS_LOCALE); // Refuses localhost and non-HTTPS origins.
if (!process.env.MCP_TOKEN) throw new Error('Load the deployment .env to verify this MCP server before packaging.');
const client = new Client({name:'ideapress-package-verification',version:pluginVersion});
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`),{requestInit:{headers:{authorization:`Bearer ${process.env.MCP_TOKEN}`},redirect:'error',signal:AbortSignal.timeout(30000)}}));
  const listed = await client.listTools();
  if (client.getServerVersion()?.name !== 'ideapress' || !listed.tools.some(t=>t.name==='list_sites') || !listed.tools.some(t=>t.name==='get_operation')) throw new Error('The endpoint is not a verified IdeaPress MCP server.');
  const metadata = await fetch(`${base}/.well-known/oauth-authorization-server`,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!metadata.ok) throw new Error('OAuth discovery failed');
  const oauth=await metadata.json();
  if (!oauth.registration_endpoint || !oauth.code_challenge_methods_supported?.includes('S256')) throw new Error('OAuth DCR/PKCE is unavailable');
  for (const field of ['registration_endpoint','authorization_endpoint','token_endpoint']) if(new URL(oauth[field]).origin!==new URL(base).origin)throw new Error('Unexpected OAuth endpoint origin');
  mkdirSync('dist',{recursive:true});
  const path=`dist/ideapress-chatgpt-codex-${pluginVersion}.zip`;
  writeFileSync(path,archive);
  console.log(`Verified ${listed.tools.length} MCP tools and OAuth discovery. Created ${path}. Credentials are excluded.`);
} finally {await client.close();}
