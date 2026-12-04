const http = require('http');
const https = require('https');
const {
  getS3Client,
  getS3PublicBaseUrl,
  HeadObjectCommand,
  GetObjectCommand
} = require('../config/storage');

// Instagram-style progressive streaming: 1 MB max per HTTP 206 chunk
const CHUNK_SIZE = 1024 * 1024;
const META_TTL_MS = 60 * 60 * 1000;
const metaCache = new Map();

const setCachedMeta = (url, meta) => {
  if (metaCache.size >= 500) {
    const firstKey = metaCache.keys().next().value;
    if (firstKey) metaCache.delete(firstKey);
  }
  metaCache.set(url, { ...meta, expiresAt: Date.now() + META_TTL_MS });
};

const getCachedMeta = (url) => {
  const entry = metaCache.get(url);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    metaCache.delete(url);
    return null;
  }
  return entry;
};

const tryResolveS3Key = (mediaUrl) => {
  try {
    const base = getS3PublicBaseUrl();
    if (base && mediaUrl.startsWith(base + '/')) {
      return decodeURIComponent(mediaUrl.slice(base.length + 1));
    }
  } catch {
    // S3 env not configured; fall back to HTTP range proxy
  }
  return null;
};

const headRemoteHttp = (url, redirectDepth = 0) => {
  return new Promise((resolve, reject) => {
    if (redirectDepth > 4) return reject(new Error('Too many redirects'));
    const parsed = new URL(url);
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(
      parsed,
      { method: 'HEAD' },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          return resolve(headRemoteHttp(nextUrl, redirectDepth + 1));
        }
        res.resume();
        resolve({
          totalSize: Number(res.headers['content-length'] || 0),
          contentType: res.headers['content-type'] || 'video/mp4',
          finalUrl: url
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(10000, () => {
      req.destroy(new Error('HEAD timeout'));
    });
    req.end();
  });
};

const resolveMediaMetadata = async (mediaUrl) => {
  const cached = getCachedMeta(mediaUrl);
  if (cached) return cached;

  const s3Key = tryResolveS3Key(mediaUrl);
  if (s3Key && process.env.AWS_S3_BUCKET) {
    try {
      const head = await getS3Client().send(
        new HeadObjectCommand({
          Bucket: process.env.AWS_S3_BUCKET,
          Key: s3Key
        })
      );
      const meta = {
        totalSize: Number(head.ContentLength || 0),
        contentType: head.ContentType || 'video/mp4',
        s3Key
      };
      setCachedMeta(mediaUrl, meta);
      return meta;
    } catch {
      // Fall back to HTTP HEAD below
    }
  }

  const httpMeta = await headRemoteHttp(mediaUrl);
  const meta = {
    totalSize: httpMeta.totalSize,
    contentType: httpMeta.contentType,
    finalUrl: httpMeta.finalUrl || mediaUrl,
    s3Key: null
  };
  setCachedMeta(mediaUrl, meta);
  return meta;
};

const parseRangeHeader = (rangeHeader, totalSize) => {
  if (!totalSize || totalSize <= 0) return { start: 0, end: CHUNK_SIZE - 1, hasKnownSize: false };
  if (!rangeHeader || !String(rangeHeader).startsWith('bytes=')) {
    const end = Math.min(CHUNK_SIZE - 1, totalSize - 1);
    return { start: 0, end, hasKnownSize: true };
  }

  const parts = String(rangeHeader).replace(/bytes=/i, '').split('-');
  const start = parseInt(parts[0], 10);
  const safeStart = Number.isFinite(start) && start >= 0 ? Math.min(start, totalSize - 1) : 0;
  const parsedEnd = parts[1] ? parseInt(parts[1], 10) : NaN;

  // Clamp every response to at most CHUNK_SIZE bytes (1MB chunks)
  const cappedEnd = Number.isFinite(parsedEnd)
    ? Math.min(parsedEnd, safeStart + CHUNK_SIZE - 1, totalSize - 1)
    : Math.min(safeStart + CHUNK_SIZE - 1, totalSize - 1);

  return {
    start: safeStart,
    end: Math.max(safeStart, cappedEnd),
    hasKnownSize: true
  };
};

/**
 * Streams remote S3 or HTTPS video strictly in bounded HTTP 206 Partial Content chunks.
 */
exports.streamRemoteVideoChunk = async (req, res, mediaUrl) => {
  if (!mediaUrl || !/^https?:\/\//i.test(mediaUrl)) {
    return res.status(400).json({ success: false, message: 'Invalid media URL' });
  }

  const meta = await resolveMediaMetadata(mediaUrl);
  const totalSize = meta.totalSize;
  const contentType = meta.contentType && meta.contentType.startsWith('video/') ? meta.contentType : 'video/mp4';

  const { start, end, hasKnownSize } = parseRangeHeader(req.headers.range, totalSize);

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Content-Type', contentType);

  // Stream directly from S3 in exact byte range when available
  if (meta.s3Key && process.env.AWS_S3_BUCKET && hasKnownSize) {
    const chunkLen = end - start + 1;
    const obj = await getS3Client().send(
      new GetObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET,
        Key: meta.s3Key,
        Range: `bytes=${start}-${end}`
      })
    );

    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
    res.setHeader('Content-Length', String(chunkLen));

    const bodyStream = obj.Body;
    req.on('close', () => {
      if (bodyStream && typeof bodyStream.destroy === 'function') {
        bodyStream.destroy();
      }
    });
    return bodyStream.pipe(res);
  }

  // Generic HTTP/HTTPS Range proxy fallback
  const targetUrl = new URL(meta.finalUrl || mediaUrl);
  const client = targetUrl.protocol === 'https:' ? https : http;
  const rangeStr = hasKnownSize ? `bytes=${start}-${end}` : `bytes=0-${CHUNK_SIZE - 1}`;

  const upstreamReq = client.request(
    targetUrl,
    {
      method: 'GET',
      headers: { Range: rangeStr }
    },
    (upstreamRes) => {
      const status = upstreamRes.statusCode === 206 ? 206 : (hasKnownSize ? 206 : 200);
      res.status(status);
      if (upstreamRes.headers['content-range']) {
        res.setHeader('Content-Range', upstreamRes.headers['content-range']);
      } else if (hasKnownSize) {
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      }
      if (upstreamRes.headers['content-length']) {
        res.setHeader('Content-Length', upstreamRes.headers['content-length']);
      }
      if (upstreamRes.headers['content-type']) {
        res.setHeader('Content-Type', upstreamRes.headers['content-type']);
      }

      req.on('close', () => {
        upstreamRes.destroy();
        upstreamReq.destroy();
      });

      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({ success: false, message: 'Failed to stream video chunk', error: err.message });
    } else {
      res.end();
    }
  });

  upstreamReq.end();
};
