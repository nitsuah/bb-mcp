/* eslint-disable prettier/prettier */
#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const sharpModule = await import(process.env.VISUAL_DIFF_SHARP_MODULE || 'sharp');
const sharp = sharpModule.default;

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i < 0 ? fallback : process.argv[i + 1];
}
const beforeDir = arg('before', '');
const afterDir = arg('after', '');
const outDir = arg('out', 'visual-review');
if (!beforeDir || !afterDir || !fs.existsSync(beforeDir) || !fs.existsSync(afterDir)) {
  console.error('Usage: node scripts/visual-diff.mjs --before DIR --after DIR [--out DIR]');
  process.exit(2);
}
const imageExt = /\.(png|jpe?g|webp|svg)$/i;
function files(dir) {
  const out = [];
  function walk(d, rel = '') {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      const r = rel ? path.join(rel, entry.name) : entry.name;
      if (entry.isDirectory()) walk(p, r);
      else if (entry.isFile() && imageExt.test(entry.name)) out.push(r);
    }
  }
  walk(dir);
  return out.sort();
}
function hash(data) { return createHash('sha256').update(data).digest('hex'); }
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function regions(mask, width, height) {
  const seen = new Uint8Array(mask.length), stack = [], result = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || seen[i]) continue;
    seen[i] = 1; stack.push(i);
    let x0 = width, y0 = height, x1 = -1, y1 = -1, area = 0;
    while (stack.length) {
      const at = stack.pop(), x = at % width, y = Math.floor(at / width);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); area++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const n = ny * width + nx;
        if (mask[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    result.push({ x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1, pixels: area });
  }
  return result.sort((a, b) => b.pixels - a.pixels);
}
function boxSvg(width, height, boxes) {
  const rects = boxes.map((r) => '<rect x="' + r.x + '" y="' + r.y +
    '" width="' + r.width + '" height="' + r.height +
    '" fill="none" stroke="#ff3030" stroke-width="2"/>').join('');
  return Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width + '" height="' + height + '">' + rects + '</svg>');
}
fs.mkdirSync(path.join(outDir, 'images'), { recursive: true });
const oldNames = files(beforeDir), newNames = files(afterDir);
const names = [...new Set([...oldNames, ...newNames])].sort();
const results = [];
let red = false, amber = false;
for (const name of names) {
  const oldExists = oldNames.includes(name), newExists = newNames.includes(name);
  const row = { name, status: 'unchanged', classification: 'GREEN' };
  if (!oldExists && newExists) {
    row.status = 'new'; row.classification = 'AMBER';
    row.reason = 'New image requires human review.'; amber = true; results.push(row); continue;
  }
  if (oldExists && !newExists) {
    row.status = 'missing'; row.classification = 'RED';
    row.reason = 'Baseline image is missing from regenerated output.'; red = true; results.push(row); continue;
  }
  const oldBytes = fs.readFileSync(path.join(beforeDir, name));
  const newBytes = fs.readFileSync(path.join(afterDir, name));
  row.beforeSha256 = hash(oldBytes); row.afterSha256 = hash(newBytes);
  if (row.beforeSha256 === row.afterSha256) {
    row.reason = 'Byte-identical.'; results.push(row); continue;
  }
  let oldImage, newImage;
  try {
    oldImage = await sharp(oldBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    newImage = await sharp(newBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch (e) {
    row.status = 'invalid'; row.classification = 'RED';
    row.reason = 'Unable to decode image: ' + e.message; red = true; results.push(row); continue;
  }
  const width = oldImage.info.width, height = oldImage.info.height;
  if (width !== newImage.info.width || height !== newImage.info.height) {
    row.status = 'dimensions-changed'; row.classification = 'AMBER';
    row.beforeDimensions = { width, height };
    row.afterDimensions = { width: newImage.info.width, height: newImage.info.height };
    row.reason = 'Image dimensions changed; review required.';
    amber = true; results.push(row); continue;
  }
  const total = width * height, channels = oldImage.info.channels;
  const mask = new Uint8Array(total);
  let changed = 0;
  for (let p = 0; p < total; p++) {
    const o = p * channels;
    if (oldImage.data[o] !== newImage.data[o] ||
        oldImage.data[o + 1] !== newImage.data[o + 1] ||
        oldImage.data[o + 2] !== newImage.data[o + 2] ||
        oldImage.data[o + 3] !== newImage.data[o + 3]) {
      mask[p] = 1; changed++;
    }
  }
  const boxes = regions(mask, width, height);
  const basename = name.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  const stem = /[\\/]/.test(name) ? hash(name).slice(0, 12) + '-' + basename : basename;
  const dir = path.join(outDir, 'images');
  await sharp(oldBytes).png().toFile(path.join(dir, stem + '.before.png'));
  await sharp(newBytes).png().toFile(path.join(dir, stem + '.after.png'));
  const heat = Buffer.alloc(total * 4), overlay = Buffer.alloc(total * 4);
  for (let p = 0; p < total; p++) {
    const o = p * 4;
    if (mask[p]) { heat[o] = 255; heat[o + 3] = 255; overlay[o] = 255; overlay[o + 3] = 255; }
    else {
      heat[o] = newImage.data[o]; heat[o + 1] = newImage.data[o + 1];
      heat[o + 2] = newImage.data[o + 2]; heat[o + 3] = 255;
      overlay[o] = newImage.data[o]; overlay[o + 1] = newImage.data[o + 1];
      overlay[o + 2] = newImage.data[o + 2]; overlay[o + 3] = 255;
    }
  }
  await sharp(heat, { raw: { width, height, channels: 4 } }).png()
    .toFile(path.join(dir, stem + '.diff.png'));
  await sharp(overlay, { raw: { width, height, channels: 4 } })
    .composite([{ input: boxSvg(width, height, boxes) }]).png()
    .toFile(path.join(dir, stem + '.annotated.png'));
  row.status = 'changed'; row.classification = 'AMBER';
  row.width = width; row.height = height; row.changedPixels = changed;
  row.changedRatio = Number((changed / total).toFixed(8));
  row.regions = boxes.slice(0, 100);
  row.gallery = ['before', 'after', 'diff', 'annotated'].map((x) =>
    'images/' + stem + '.' + x + '.png');
  row.reason = 'Pixel change detected. Pixel counts do not establish semantic correctness.';
  amber = true; results.push(row);
}
const decision = red ? 'RED' : amber ? 'AMBER' : 'GREEN';
const report = {
  schemaVersion: 1, decision,
  policy: 'Only byte-identical images are GREEN; all visual changes require review.',
  generatedAt: new Date().toISOString(),
  provenance: {
    sourceSha: process.env.GITHUB_SHA || null,
    baseSha: process.env.VISUAL_BASE_SHA || null,
    workflowRef: process.env.GITHUB_WORKFLOW_REF || null,
    browser: process.env.VISUAL_BROWSER || 'not-declared',
    viewport: process.env.VISUAL_VIEWPORT || 'not-declared',
  },
  summary: {
    images: results.length,
    unchanged: results.filter((x) => x.status === 'unchanged').length,
    changed: results.filter((x) => x.status === 'changed').length,
    new: results.filter((x) => x.status === 'new').length,
    missing: results.filter((x) => x.status === 'missing').length,
    changedPixels: results.reduce((n, x) => n + (x.changedPixels || 0), 0),
  },
  images: results,
};
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
const rows = results.map((r) => {
  const imgs = (r.gallery || []).map((src) =>
    '<figure><img loading="lazy" src="' + src + '" alt="' + esc(src) +
    '"><figcaption>' + esc(src.split('.').slice(-2, -1)[0]) + '</figcaption></figure>').join('');
  const boxes = (r.regions || []).slice(0, 15).map((b) =>
    b.x + ',' + b.y + ' ' + b.width + 'x' + b.height + ' (' + b.pixels + 'px)').join('<br>');
  return '<tr><td>' + esc(r.name) + '</td><td>' + r.status + '</td><td>' +
    r.classification + '</td><td>' + (r.changedPixels || 0) + '</td><td>' +
    boxes + '<div class="gallery">' + imgs + '</div><small>' + esc(r.reason || '') +
    '</small></td></tr>';
}).join('\n');
const page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
  '<title>Visual review</title><style>body{font:14px system-ui;margin:24px;background:#111;color:#eee}' +
  'table{border-collapse:collapse;width:100%}td,th{border:1px solid #555;padding:8px;vertical-align:top}' +
  'img{width:100%;height:auto}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}' +
  'figure{margin:0}small{color:#aaa}</style><h1>Visual review: ' + decision +
  '</h1><p>' + report.summary.unchanged + ' unchanged; ' + report.summary.changed +
  ' changed; ' + report.summary.new + ' new; ' + report.summary.missing +
  ' missing; ' + report.summary.changedPixels + ' changed pixels.</p>' +
  '<table><thead><tr><th>Image</th><th>Status</th><th>Decision</th><th>Changed px</th><th>Regions / gallery</th></tr></thead><tbody>' +
  rows + '</tbody></table></html>';
fs.writeFileSync(path.join(outDir, 'index.html'), page);
console.log(JSON.stringify({ decision, summary: report.summary }, null, 2));
if (decision === 'RED') process.exitCode = 1;
