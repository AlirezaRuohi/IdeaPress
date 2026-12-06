import { createTools } from '../server/tools.js';
import { writeFileSync } from 'node:fs';
const engine=createTools({},()=>{},'');
const hidden=[...engine.tools.values()].filter(t=>t.appOnly).length;
writeFileSync('docs/TOOLS.md','# MCP tool catalog\n\n'+engine.tools.size+' tools registered ('+(engine.tools.size-hidden)+' model-visible, '+hidden+' app-only human decision). Strict proposals remain the default. Owner-configured balanced policies permit bounded low-risk actions; sensitive writes require human approval. The inline card uses a private actor-bound ticket, not a model confirmation flag.\n\n| Tool | Mode | Purpose |\n|---|---|---|\n'+[...engine.tools.values()].map(t=>'| `'+t.name+'` | '+(t.appOnly?'Human card only':t.readOnly?'Read':t.localAction?'Local control':t.batchPlan?'Batch plan':'Policy / propose')+' | '+t.description+' |').join('\n')+'\n');
