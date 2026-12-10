const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const PUBLIC_DIR = path.resolve(__dirname, '../../frontend/public');

async function fetchImageBuffer(url, timeoutMs = 8000) {
  if (!url || typeof url !== 'string') return null;

  if (url.startsWith('data:image')) {
    const [meta, b64] = url.split(',');
    const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'image/png';
    return { buffer: Buffer.from(b64, 'base64'), mime };
  }

  // Resolve relative /logo.png etc. from frontend/public
  if (url.startsWith('/')) {
    const localPath = path.join(PUBLIC_DIR, url.replace(/^\/+/, ''));
    if (fs.existsSync(localPath)) {
      const buffer = fs.readFileSync(localPath);
      const ext = path.extname(localPath).toLowerCase();
      const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      return { buffer, mime };
    }
    return null;
  }

  if (!url.startsWith('http')) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const mime = res.headers.get('content-type') || 'image/jpeg';
    return { buffer, mime };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function toBase64(url) {
  const res = await fetchImageBuffer(url);
  if (!res) return null;
  return `data:${res.mime};base64,${res.buffer.toString('base64')}`;
}

async function loadImgDataUrl(url, timeoutMs = 8000) {
  const res = await fetchImageBuffer(url, timeoutMs);
  if (!res) return null;
  try {
    const meta = await sharp(res.buffer).metadata();
    const isPng = res.mime.includes('png') || meta.format === 'png';
    // Convert webp/other formats to jpeg for jsPDF compatibility
    let outBuf = res.buffer;
    let format = isPng ? 'PNG' : 'JPEG';
    let mime = isPng ? 'image/png' : 'image/jpeg';
    if (meta.format && !['png', 'jpeg', 'jpg'].includes(meta.format)) {
      outBuf = await sharp(res.buffer).jpeg({ quality: 85 }).toBuffer();
      format = 'JPEG';
      mime = 'image/jpeg';
    }
    return {
      dataUrl: `data:${mime};base64,${outBuf.toString('base64')}`,
      format,
      width: meta.width || 400,
      height: meta.height || 300
    };
  } catch {
    return {
      dataUrl: `data:${res.mime};base64,${res.buffer.toString('base64')}`,
      format: res.mime.includes('png') ? 'PNG' : 'JPEG',
      width: 400,
      height: 300
    };
  }
}

module.exports = {
  toBase64,
  loadImgDataUrl
};
