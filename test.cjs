'use strict';
const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const main=path.join(__dirname,'index.cjs');const same='{"entities":["a","b"]}';
function withFixture(fn){const top=fs.mkdtempSync(path.join(os.tmpdir(),'jsonlocal-gate-'));try{const workspace=path.join(top,'workspace');fs.mkdirSync(workspace);const file=path.join(workspace,'response.json');const out=path.join(top,'output');fs.writeFileSync(file,same);fn({top,workspace,file,out})}finally{fs.rmSync(top,{recursive:true,force:true})}}
function invoke(f,overrides={}){fs.writeFileSync(f.out,'');const env={...process.env,GITHUB_WORKSPACE:f.workspace,GITHUB_OUTPUT:f.out,'INPUT_PAYLOAD-PATH':'response.json','INPUT_PROVIDER':'openai','INPUT_FINISH-REASON':'stop','INPUT_FINAL-CANDIDATE-CONFIRMED':'true',...overrides};const run=spawnSync(process.execPath,[main],{env,encoding:'utf8',timeout:5000});assert.equal(run.error,undefined);return {status:run.status,log:run.stdout+run.stderr,out:fs.readFileSync(f.out,'utf8')}}
const cases=[
 ['openai','stop','true',0,'VALID_JSON_STOP_REPORTED'],['openai','length','true',1,'LIMIT_REPORTED'],
 ['openai','content_filter','true',1,'BLOCKED_REPORTED'],['openai','tool_calls','true',1,'WORKFLOW_NOT_VERIFIED'],
 ['openai','stop','false',1,'FINAL_CANDIDATE_UNCONFIRMED'],['openai','stop','TRUE',1,'FINAL_CANDIDATE_UNCONFIRMED'],
 ['openai','','true',1,'COMPLETION_UNKNOWN'],['openai','__proto__','true',1,'COMPLETION_UNKNOWN'],
 ['claude','end_turn','true',0,'VALID_JSON_STOP_REPORTED'],['claude','max_tokens','true',1,'LIMIT_REPORTED'],
 ['claude','stop_sequence','true',1,'CUSTOM_STOP_REVIEW'],['claude','refusal','true',1,'BLOCKED_REPORTED'],
 ['claude','pause_turn','true',1,'WORKFLOW_NOT_VERIFIED'],['gemini','STOP','true',0,'VALID_JSON_STOP_REPORTED'],
 ['gemini','MAX_TOKENS','true',1,'LIMIT_REPORTED'],['gemini','CONTINUATION','true',1,'WORKFLOW_NOT_VERIFIED'],
 ['gemini','OTHER','true',1,'COMPLETION_UNKNOWN'],['__proto__','stop','true',1,'COMPLETION_UNKNOWN']
];
for(const [provider,reason,confirm,status,verdict] of cases)test(provider+' '+reason+' '+confirm,()=>withFixture(f=>{const r=invoke(f,{'INPUT_PROVIDER':provider,'INPUT_FINISH-REASON':reason,'INPUT_FINAL-CANDIDATE-CONFIRMED':confirm});assert.equal(r.status,status);assert(r.out.includes('verdict='+verdict+'\n'));assert(r.out.includes('gate-pass='+String(status===0)+'\n'));assert(r.out.includes('syntax=valid\n'));assert(!r.log.includes('entities'))}));
test('malformed JSON at stop',()=>withFixture(f=>{fs.writeFileSync(f.file,'{');const r=invoke(f);assert.equal(r.status,1);assert(r.out.includes('JSON_NOT_VALID'));assert(r.out.includes('syntax=invalid'))}));
test('empty JSON',()=>withFixture(f=>{fs.writeFileSync(f.file,' \r\n');const r=invoke(f);assert.equal(r.status,1);assert(r.out.includes('syntax=empty'))}));
test('malformed JSON at limit',()=>withFixture(f=>{fs.writeFileSync(f.file,'{');const r=invoke(f,{'INPUT_FINISH-REASON':'length'});assert.equal(r.status,1);assert(r.out.includes('LIMIT_REPORTED'));assert(r.out.includes('syntax=invalid'))}));
for(const name of ['../outside.json','/etc/passwd','C:\\Windows\\win.ini','a/../response.json','response.json\n','response.json:stream','not-found.json','.', ''])test('reject unsafe or absent path '+JSON.stringify(name),()=>withFixture(f=>{const r=invoke(f,{'INPUT_PAYLOAD-PATH':name});assert.equal(r.status,1);assert(r.out.includes('INPUT_NOT_CHECKED'));if(name.length>1)assert(!r.log.includes(name))}));
test('reject symlink outside workspace',()=>withFixture(f=>{const outside=path.join(f.top,'outside.json');fs.writeFileSync(outside,same);fs.symlinkSync(outside,path.join(f.workspace,'linked.json'));const r=invoke(f,{'INPUT_PAYLOAD-PATH':'linked.json'});assert.equal(r.status,1);assert(r.out.includes('INPUT_NOT_CHECKED'))}));
test('reject ancestor symlink escape',()=>withFixture(f=>{const outside=path.join(f.top,'outside');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'file.json'),same);fs.symlinkSync(outside,path.join(f.workspace,'linked'),'dir');const r=invoke(f,{'INPUT_PAYLOAD-PATH':'linked/file.json'});assert.equal(r.status,1);assert(r.out.includes('INPUT_NOT_CHECKED'))}));
test('oversized file',()=>withFixture(f=>{fs.writeFileSync(f.file,Buffer.alloc(1024*1024+1,32));const r=invoke(f);assert.equal(r.status,1);assert(r.out.includes('INPUT_NOT_CHECKED'))}));
test('invalid UTF8 bytes',()=>withFixture(f=>{fs.writeFileSync(f.file,Buffer.from([0xff,0xfe]));const r=invoke(f);assert.equal(r.status,1);assert(r.out.includes('INPUT_NOT_CHECKED'))}));
test('private data and injection not logged/output',()=>withFixture(f=>{fs.writeFileSync(f.file,'{"SECRET_KEY_TEST":"SECRET_VALUE_TEST"}');const r=invoke(f,{'INPUT_FINISH-REASON':'UNKNOWN_TEST\n::warning::FAKE'});assert.equal(r.status,1);assert(!/SECRET_|UNKNOWN_TEST|FAKE/.test(r.log+r.out));assert(r.out.includes('COMPLETION_UNKNOWN'))}));
test('output missing is failure',()=>withFixture(f=>{const r=invoke(f,{GITHUB_OUTPUT:''});assert.equal(r.status,2);assert.equal(r.out,'')}));
