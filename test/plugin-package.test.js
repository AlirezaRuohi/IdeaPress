import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { pluginFiles, pluginArchive } from '../server/plugin-package.js';

test('one portable plugin declares OAuth MCP and both ChatGPT and Codex workflows without credentials',()=>{
  const files=pluginFiles('https://ideapress.example');
  const manifest=JSON.parse(files['plugin.json']),mcp=JSON.parse(files['mcp.json']);
  assert.equal(manifest.$schema,'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert(manifest.extensions['com.openai'].interface.shortDescription.length<=30);
  assert.equal(mcp.mcpServers.ideapress.url,'https://ideapress.example/mcp');
  assert.equal(mcp.mcpServers.ideapress.type,'streamable-http');
  assert.deepEqual(mcp.mcpServers.ideapress.extensions['com.openai'].auth.client,{mode:'dcr'});
  assert.match(files['skills/wordpress-management/agents/openai.yaml'],/- CHAT\n\s+- CODEX/);
  const zip=unzipSync(pluginArchive('https://ideapress.example'));
  assert.equal(Object.keys(zip).length,6);
  for(const [path,body] of Object.entries(zip)){
    assert(path.startsWith('ideapress/'));assert(!path.includes('..'));assert(!path.includes('.env'));
    assert.equal(strFromU8(body),files[path.slice('ideapress/'.length)]);
  }
  assert(!JSON.stringify(mcp).includes('MCP_TOKEN'));
  assert(!mcp.mcpServers.ideapress.headers);
});

test('plugin exports refuse local, insecure, credential-bearing or path-specific deployment origins',()=>{
  for(const url of ['http://localhost:3100','https://localhost','https://127.0.0.1','https://192.168.1.2','https://project.local','https://project.test','https://user:password@site.example','https://site.example/path','https://site.example?token=secret'])assert.throws(()=>pluginFiles(url),undefined,url);
});

test('localized plugin packages keep the same authenticated MCP contract',()=>{
  const origin='https://ideapress.example';
  const original=pluginFiles(origin);
  const localized=pluginFiles(origin,'es-MX');
  const manifest=JSON.parse(localized['plugin.json']);
  const ui=manifest.extensions['com.openai'].interface;
  assert.match(ui.shortDescription,/ChatGPT y Codex/);
  assert.equal(ui.defaultPrompt[0],'Muestra mis sitios WordPress conectados.');
  assert.equal(localized['mcp.json'],original['mcp.json']);
  const archive=unzipSync(pluginArchive(origin,'zh-TW'));
  assert.match(strFromU8(archive['ideapress/plugin.json']),/列出我已連線的 WordPress 網站/);
  assert.deepEqual(pluginFiles(origin,'he-IL'),original);
});
