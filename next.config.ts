import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: [
      'lucide-react',
      '@hugeicons/react',
      '@hugeicons/core-free-icons',
    ],
  },
  webpack: (config) => {
    // Evitar que pdfjs-dist intente resolver el módulo nativo 'canvas' en compilación servidor
    config.resolve.alias.canvas = false;
    config.resolve.alias.encoding = false;
    return config;
  },
};

export default nextConfig;
