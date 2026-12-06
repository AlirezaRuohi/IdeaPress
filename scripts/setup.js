import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const secret=()=>randomBytes(32).toString('base64url');
try {
  writeFileSync('.env',`PORT=3100\nHOST=127.0.0.1\nPUBLIC_URL=http://localhost:3100\nDATA_DIR=./data\nENCRYPTION_KEY=${randomBytes(32).toString('hex')}\nADMIN_PASSWORD=${secret()}\nMCP_TOKEN=${secret()}\nOPENAI_API_KEY=\nOPENAI_MODEL=gpt-4.1-mini\nWP_ALLOWED_HOSTS=\n`,{flag:'wx',mode:0o600});
  console.log('Created .env with random secrets. Open it locally to copy ADMIN_PASSWORD into the dashboard. Keep it private and back it up with data/.');
} catch(e) {if(e.code==='EEXIST'){console.error('.env already exists; preserved.');process.exitCode=1;}else throw e;}
