/* global process */
const apiRemotePatterns = [];
if (process.env.NEXT_PUBLIC_API_URL) {
  try {
    const parsedApiUrl = new URL(process.env.NEXT_PUBLIC_API_URL);
    apiRemotePatterns.push({
      protocol: parsedApiUrl.protocol.replace(':', ''),
      hostname: parsedApiUrl.hostname,
      ...(parsedApiUrl.port ? { port: parsedApiUrl.port } : {}),
    });
  } catch {
    // Ignore malformed NEXT_PUBLIC_API_URL during static config evaluation
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true, // Re-enabled: helps detect side-effect bugs and deprecated APIs
  transpilePackages: ['@repo/ui'],
  output: process.env.VERCEL ? undefined : "standalone",
  compress: true,
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: 'agmcxtvnvkahjtbkpqco.supabase.co' },
      { protocol: 'https', hostname: 'api.qrserver.com' },
      ...apiRemotePatterns,
      ...(process.env.NODE_ENV !== 'production'
        ? [
            { protocol: 'http', hostname: 'localhost' },
            { protocol: 'http', hostname: '127.0.0.1' },
          ]
        : []),
    ],
  },
  compiler: {
    removeConsole:
      process.env.NODE_ENV === "production"
        ? { exclude: ["error", "warn"] }
        : false,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(self), geolocation=(self)',
          },
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
        ],
      },
    ];
  },
};

export default nextConfig;