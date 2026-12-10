'use strict';

// Static route inventory: compares literal NEXT_PUBLIC_API_URL call sites in
// the frontend with documented Express API paths. This is a review aid, not an
// assertion that undocumented/dynamically assembled routes are missing.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const swagger = require(path.join(root, 'backend/swagger-output.json'));
const backendPaths = Object.keys(swagger.paths || {});

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(jsx?|tsx?)$/.test(entry.name) ? [full] : [];
  });
}

function normalize(raw) {
  let value = raw
    .split('?')[0]
    .replace(/\$\{[^}]*\}/g, '{param}')
    .replace(/\\/g, '/')
    .replace(/\/$/, '');
  if (!value.startsWith('/')) value = `/${value}`;
  return value;
}

function routeMatches(frontendSuffix) {
  const target = normalize(`/api${frontendSuffix}`);
  return backendPaths.find((candidate) => {
    const candidateParts = normalize(candidate).split('/').filter(Boolean);
    const targetParts = target.split('/').filter(Boolean);
    return candidateParts.length === targetParts.length && candidateParts.every((part, index) => {
      const targetPart = targetParts[index];
      return (part.startsWith('{') && part.endsWith('}')) ||
        (targetPart.startsWith('{') && targetPart.endsWith('}')) ||
        part === targetPart;
    });
  });
}

const refs = new Map();
for (const file of [...walk(path.join(root, 'frontend/app')), ...walk(path.join(root, 'frontend/components'))]) {
  const source = fs.readFileSync(file, 'utf8');
  const templates = source.matchAll(/`([^`]*\$\{process\.env\.NEXT_PUBLIC_API_URL\}[^`]*)`/g);
  for (const match of templates) {
    const template = match[1];
    const anchor = 'process.env.NEXT_PUBLIC_API_URL}';
    let suffix = template.slice(template.indexOf(anchor) + anchor.length);
    const firstInterpolation = suffix.indexOf('${');
    if (firstInterpolation > 0 && suffix[firstInterpolation - 1] !== '/') {
      suffix = suffix.slice(0, firstInterpolation); // query-builder or path variable appended after the literal route
    }
    const clean = normalize(suffix);
    if (!refs.has(clean)) refs.set(clean, []);
    refs.get(clean).push(path.relative(root, file));
  }
}

const results = [...refs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([frontendPath, files]) => ({
  frontendPath,
  files: [...new Set(files)],
  backendPath: routeMatches(frontendPath),
  documented: Boolean(routeMatches(frontendPath))
}));

const summary = {
  frontendLiteralRoutes: results.length,
  documentedMatches: results.filter((item) => item.documented).length,
  unmatched: results.filter((item) => !item.documented)
};
console.log(JSON.stringify(summary, null, 2));
