import type { NextConfig } from 'next';

const CODE_SANDBOX_HEADERS = [
  { key: 'Content-Security-Policy', value: "sandbox; default-src 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
];

const nextConfig: NextConfig = {
  // Proxy API requests to the backend server
  async rewrites() {
    const apiUrl = process.env.API_URL || 'http://localhost:3100';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiUrl}/api/v1/:path*`,
      },
      {
        source: '/mcp',
        destination: `${apiUrl}/mcp`,
      },
    ];
  },
  // Enforce sandbox CSP on proxied code documents at the Vercel edge so
  // ?format=html / ?format=xml responses can never execute scripts same-origin
  // even while the upstream Hetzner container or CDN cache lags.
  async headers() {
    return [
      {
        source: '/api/v1/jurisdictions/:id/code/:path*',
        headers: CODE_SANDBOX_HEADERS,
      },
      {
        source: '/api/v1/jurisdictions/:id/codes/:codeId/code/:path*',
        headers: CODE_SANDBOX_HEADERS,
      },
    ];
  },
};

export default nextConfig;
