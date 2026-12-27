'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const root = path.join(__dirname,'..','skills','jsonlocal-llm-completion-check');
const cli = path.join(root,'scripts','check.cjs');
const standard = ['--provider','openai','--reason','stop','--confirmed','true'];
const sample = '{"entities":["a","b"],"synthetic_canary":"payload-canary-9cfc2"}';
const inputNotChecked = ['INPUT_NOT_CHECKED','not_checked',1];
function invoke(args, payload, expected) {
  const p = spawnSync(process.execPath,[cli,...args],{input:payload,encoding:'utf8',timeout:10000,maxBuffer:4096});
  assert.ifError(p.error);
  assert.equal(p.signal,null);
  const [verdict,syntax,status] = expected;
  assert.equal(p.status,status);
  assert.equal(p.stdout,JSON.stringify({verdict,syntax,'gate-pass':status===0})+'\n');
  assert.equal(p.stderr,'');
}
function a(provider,reason,confirmed='true') {return ['--provider',provider,'--reason',reason,'--confirmed',confirmed]}
const cases = [
 ['synthetic sample',standard,sample,['VALID_JSON_STOP_REPORTED','valid',0]],
 ['same JSON limit',a('openai','length'),sample,['LIMIT_REPORTED','valid',1]],
 ['empty reason',a('openai',''),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['omitted reason',['--provider','openai','--confirmed','true'],sample,['COMPLETION_UNKNOWN','valid',1]],
 ['not confirmed',a('openai','stop','false'),sample,['FINAL_CANDIDATE_UNCONFIRMED','valid',1]],
 ['false lower case',a('openai','length','false'),sample,['LIMIT_REPORTED','valid',1]],
 ['Claude normal',a('claude','end_turn'),sample,['VALID_JSON_STOP_REPORTED','valid',0]],
 ['Claude limit',a('claude','max_tokens'),sample,['LIMIT_REPORTED','valid',1]],
 ['Claude custom stop',a('claude','stop_sequence'),sample,['CUSTOM_STOP_REVIEW','valid',1]],
 ['Claude refusal',a('claude','refusal'),sample,['BLOCKED_REPORTED','valid',1]],
 ['Claude tool',a('claude','tool_use'),sample,['WORKFLOW_NOT_VERIFIED','valid',1]],
 ['Gemini normal',a('gemini','STOP'),sample,['VALID_JSON_STOP_REPORTED','valid',0]],
 ['Gemini continuation',a('gemini','CONTINUATION'),sample,['WORKFLOW_NOT_VERIFIED','valid',1]],
 ['Gemini failure',a('gemini','MALFORMED_RESPONSE'),sample,['PROVIDER_FAILURE_REPORTED','valid',1]],
 ['case-sensitive reason',a('openai','STOP'),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['private raw reason',a('openai','unknown\nsecret-canary-89a'),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['argument injection string',a('openai','$(touch /tmp/nope); --confirmed true'),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['prototype name __proto__',a('openai','__proto__'),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['prototype name constructor',a('openai','constructor'),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['prototype name toString',a('openai','toString'),sample,['COMPLETION_UNKNOWN','valid',1]],
 ['empty',standard,'',['JSON_NOT_VALID','empty',1]],
 ['whitespace only',standard,' \n\r\t',['JSON_NOT_VALID','empty',1]],
 ['malformed secret',standard,'{"payload-canary-9cfc2":',['JSON_NOT_VALID','invalid',1]],
 ['valid root null',standard,'null',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['valid root array',standard,'[1,2]',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['valid root scalar string',standard,'"text"',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['valid root boolean',standard,'false',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['valid root number',standard,'9',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['duplicate keys syntax only',standard,'{"a":1,"a":2}',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['unsafe numbers syntax only',standard,'{"a":9007199254740993}',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['BOM preserved invalid',standard,Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from('{}')]),['JSON_NOT_VALID','invalid',1]],
 ['invalid UTF8 byte',standard,Buffer.from([0xff]),inputNotChecked],
 ['incomplete UTF8',standard,Buffer.from([0xe2,0x82]),inputNotChecked],
 ['1M decoded units',standard,'"'+ 'x'.repeat(999998)+'"',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['above 1M units below byte cap',standard,'"'+ 'x'.repeat(999999)+'"',inputNotChecked],
 ['exactly 1MiB bytes',standard,'"'+ 'é'.repeat(524287)+'"',['VALID_JSON_STOP_REPORTED','valid',0]],
 ['1MiB plus byte',standard,'"'+ 'é'.repeat(524287)+'" ',inputNotChecked],
 ['1MiB plus chunks',standard,Buffer.alloc(1048577,32),inputNotChecked],
];
for(const [name,args,payload,expected] of cases) test(name,()=>invoke(args,payload,expected));
const usage=['USAGE_ERROR','not_checked',2];
for(const [name,args] of [
 ['missing provider',['--reason','stop','--confirmed','true']],
 ['unsupported provider',a('openai-responses','stop')],
 ['prototype provider',a('__proto__','stop')],
 ['missing confirmed',['--provider','openai','--reason','stop']],
 ['invalid bool uppercase',a('openai','stop','TRUE')],
 ['invalid bool zero',a('openai','stop','0')],
 ['invalid bool 1',a('openai','stop','1')],
 ['invalid bool whitespace',a('openai','stop',' true')],
 ['empty bool',a('openai','stop','')],
 ['duplicate flag',[...standard,'--confirmed','false']],
 ['unknown flag',[...standard,'--extra','secret-canary-unknown']],
 ['dangling flag',[...standard,'--reason']],
 ['argument shell string',['--provider','openai;echo secret-canary','--confirmed','true']],
 ['no args',[]]
])test(name,()=>invoke(args,sample,usage));
test('skill frontmatter and provenance',()=>{
 const md=fs.readFileSync(path.join(root,'SKILL.md'),'utf8'); const match=md.match(/^---\n([\s\S]*?)\n---\n/);
 assert.ok(match); assert.match(match[1],/^name: jsonlocal-llm-completion-check$/m);
 assert.ok(!/^allowed-tools:/m.test(match[1]));
 assert.ok(md.includes('8e161776a1bb048fb1b6eb38106a683f42b38e19'));
 const core=fs.readFileSync(path.join(root,'scripts','diagnose.cjs'));
 const sha=crypto.createHash('sha1').update('blob '+core.length+'\0').update(core).digest('hex');
 assert.equal(sha,'8bf84174da73cf5566e30e3e65704e620846e08d');
 const lic=fs.readFileSync(path.join(root,'LICENSE'));
 assert.equal(crypto.createHash('sha1').update('blob '+lic.length+'\0').update(lic).digest('hex'),'2eb3fd46fb7d516f5d610c6a7a91b3af3c120329');
});
