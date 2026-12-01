/** @type {import('next').NextConfig} */
const s3ImageDomain = (() => {
  const value = process.env.NEXT_PUBLIC_AWS_S3_PUBLIC_BASE_URL || process.env.AWS_S3_PUBLIC_BASE_URL;
  if (!value) return null;

  try {
    return new URL(value).hostname;
  } catch {
    return value.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  }
})();

const imageDomains = [
  s3ImageDomain,
  'rentalmeet.s3.ap-south-1.amazonaws.com',
  'res.cloudinary.com'
].filter(Boolean);

const nextConfig = {
  compress: true,
  poweredByHeader: false,
  images: {
    domains: [...new Set(imageDomains)],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 86400,
  },
  env: {
    API_URL: process.env.NEXT_PUBLIC_API_URL || '/api',
  },
  async headers() {
    return [
      {
        source: '/:all*(svg|jpg|jpeg|png|webp|avif|ico|woff2)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=2592000, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },
  ...(process.env.ENABLE_LOCAL_API_PROXY === 'true'
    ? {
        async rewrites() {
          return {
            beforeFiles: [
              {
                source: '/api/:path*',
                destination: 'http://127.0.0.1:5000/api/:path*',
              },
            ],
          };
        },
      }
    : {}),
};

module.exports = nextConfig;
