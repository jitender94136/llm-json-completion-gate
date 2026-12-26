'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { TextDecoder } = require('node:util');
const { diagnose } = require('./diagnose.cjs');

const MAX_BYTES = 1024 * 1024;
const input = key => process.env['INPUT_' + key.toUpperCase()] || '';
function within(root, candidate) {
  const relative = path.relative(root, candidate);
  return Boolean(relative) && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}
function readFixture(rootPath, relativeName) {
  if (!rootPath || !relativeName || path.isAbsolute(relativeName) || path.win32.isAbsolute(relativeName)
      || /[\x00-\x1f\x7f:\\]/.test(relativeName) || relativeName.split('/').some(x => !x || x === '..' || x === '.')) {
    throw new Error('invalid path');
  }
  const root = fs.realpathSync(rootPath);
  const candidate = path.resolve(root, relativeName);
  if (!within(root, candidate) || !fs.lstatSync(candidate).isFile()) throw new Error('not a workspace regular file');
  const resolved = fs.realpathSync(candidate);
  if (!within(root, resolved)) throw new Error('outside workspace');
  const fd = fs.openSync(resolved, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('unsupported file');
    const data = Buffer.alloc(MAX_BYTES + 1);
    let n=0;
    while (n < data.length) {
      const got = fs.readSync(fd, data, n, data.length-n, null);
      if (got===0) break;
      n += got;
    }
    if (n>MAX_BYTES) throw new Error('file too large');
    return new TextDecoder('utf-8', {fatal:true,ignoreBOM:true}).decode(data.subarray(0,n));
  } finally { fs.closeSync(fd); }
}
function run() {
  let result;
  try {
    const payload=readFixture(process.env.GITHUB_WORKSPACE,input('payload-path'));
    result=diagnose(payload,input('provider'),input('finish-reason'),input('final-candidate-confirmed')==='true');
  } catch {
    // No filenames, system errors, response data or untrusted metadata in logs.
    result={code:'INPUT_NOT_CHECKED',syntax:'not_checked'};
  }
  const pass=result.code==='VALID_JSON_STOP_REPORTED';
  try {
    if (!process.env.GITHUB_OUTPUT) throw new Error('missing output');
    fs.appendFileSync(process.env.GITHUB_OUTPUT,
      'verdict='+result.code+'\nsyntax='+result.syntax+'\ngate-pass='+String(pass)+'\n','utf8');
  } catch {
    console.error('JSONLocal completion gate: output file unavailable.');
    return 2;
  }
  console.log('JSONLocal completion gate: '+result.code+'; JSON syntax: '+result.syntax+'.');
  if (!pass) {
    console.error('Response did not pass the syntax/termination gate. Review the provider metadata and expected data.');
    return 1;
  }
  console.log('Syntax and reported stop only: run schema and business acceptance checks separately.');
  return 0;
}
if(require.main===module)process.exitCode=run();
module.exports={readFixture,run};
