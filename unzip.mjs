import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const zipPath = process.argv[2] || '/tmp/app.zip';
const outDir = process.argv[3] || process.cwd();
const buf = readFileSync(zipPath);

let eocd = -1;
for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i -= 1) {
  if (buf.readUInt32LE(i) === 0x06054b50) {
    eocd = i;
    break;
  }
}
if (eocd < 0) throw new Error('Not a zip archive (end of central directory not found).');

const count = buf.readUInt16LE(eocd + 10);
let p = buf.readUInt32LE(eocd + 16);
let extracted = 0;

for (let n = 0; n < count; n += 1) {
  if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Corrupt zip central directory.');
  const method = buf.readUInt16LE(p + 10);
  const compressedSize = buf.readUInt32LE(p + 20);
  const nameLen = buf.readUInt16LE(p + 28);
  const extraLen = buf.readUInt16LE(p + 30);
  const commentLen = buf.readUInt16LE(p + 32);
  const localOffset = buf.readUInt32LE(p + 42);
  const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
  p += 46 + nameLen + extraLen + commentLen;

  if (name.endsWith('/')) {
    mkdirSync(join(outDir, name), { recursive: true });
    continue;
  }
  if (name.startsWith('__MACOSX/')) continue;
  if (buf.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Corrupt zip entry: ${name}`);
  const localNameLen = buf.readUInt16LE(localOffset + 26);
  const localExtraLen = buf.readUInt16LE(localOffset + 28);
  const start = localOffset + 30 + localNameLen + localExtraLen;
  const data = buf.subarray(start, start + compressedSize);
  const out = method === 0 ? data : inflateRawSync(data);
  const dest = join(outDir, name);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, out);
  extracted += 1;
}

console.log(`Extracted ${extracted} files into ${outDir}`);
