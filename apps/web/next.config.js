const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: path.join(__dirname, '../../'),

  // Allow dev access from local network (mobile testing, etc.)
  allowedDevOrigins: ['192.168.0.103', 'http://192.168.0.103:3000'],

  // HTTP response headers hardening
  async headers() {
    return [
      {
        // Apply to all routes
        source: '/(.*)',
        headers: [
          // Prevent cookie caching at CDN/proxy layer
          {
            key: 'Cache-Control',
            value: 'no-store, max-age=0',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
