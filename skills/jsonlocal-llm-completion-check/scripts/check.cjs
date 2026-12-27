'use strict';
const { TextDecoder } = require('node:util');
const { diagnose } = require('./diagnose.cjs');

const MAX_BYTES = 1024 * 1024;
const MAX_CHARS = 1000000;
const supportedProviders = new Set(['openai', 'claude', 'gemini']);
const supportedFlags = new Set(['--provider', '--reason', '--confirmed']);
function parseArgs(args) {
  if (args.length % 2 !== 0) return null;
  const values = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!supportedFlags.has(key) || values.has(key)) return null;
    values.set(key, args[i + 1]);
  }
  const provider = values.get('--provider');
  const confirmation = values.get('--confirmed');
  if (!supportedProviders.has(provider) || !['true', 'false'].includes(confirmation)) return null;
  // An omitted or explicitly empty reason means missing metadata, never normal stop.
  return { provider, reason: values.get('--reason') ?? '', confirmed: confirmation === 'true' };
}
async function readStdin() {
  // Fixed capacity; do not retain an unbounded list of chunks.
  const data = Buffer.alloc(MAX_BYTES);
  let size = 0;
  for await (const chunk of process.stdin) {
    if (!Buffer.isBuffer(chunk) || chunk.length > MAX_BYTES - size) {
      throw new Error('unsupported input');
    }
    chunk.copy(data, size);
    size += chunk.length;
  }
  // Preserve a BOM for consistency with the published gate's JSON parser.
  const payload = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data.subarray(0, size));
  if (payload.length > MAX_CHARS) throw new Error('unsupported input');
  return payload;
}
function emit(code, syntax, pass) {
  process.stdout.write(JSON.stringify({ verdict: code, syntax, 'gate-pass': pass }) + '\n');
}
async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (!args) {
    emit('USAGE_ERROR', 'not_checked', false);
    return 2;
  }
  let result;
  try {
    const payload = await readStdin();
    result = diagnose(payload, args.provider, args.reason, args.confirmed);
  } catch {
    // Never echo input, arguments, payload, error details or paths.
    result = { code: 'INPUT_NOT_CHECKED', syntax: 'not_checked' };
  }
  const pass = result.code === 'VALID_JSON_STOP_REPORTED' && result.syntax === 'valid' && args.confirmed === true;
  emit(result.code, result.syntax, pass);
  return pass ? 0 : 1;
}
run().then(code => { process.exitCode = code; }, () => { process.exitCode = 2; });
