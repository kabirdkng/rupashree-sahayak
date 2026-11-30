import { existsSync } from 'fs';
import path from 'path';
import { config } from 'dotenv';
import type { NextConfig } from 'next';

const rootEnv = path.resolve(__dirname, '../../.env');
if (existsSync(rootEnv)) config({ path: rootEnv });

const nextConfig: NextConfig = {
  transpilePackages: ['@rupashree/shared'],
  ...(process.env.DOCKER_BUILD === '1' ? { output: 'standalone' as const } : {}),
  outputFileTracingRoot: path.join(__dirname, '../..'),
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
