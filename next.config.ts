/** @type {import('next').NextConfig} */
const nextConfig = {
    async headers() {
        return [
            {
                source: '/(.*)',
                headers: [
                    { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
                    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
                    {
                        key: 'Content-Security-Policy',
                        value: "default-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; worker-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:; connect-src * blob: data:; img-src * blob: data:; style-src 'self' 'unsafe-inline';"
                    },
                ],
            },
        ];
    },
    turbopack: {},
    webpack: (config: any, { isServer }: any) => {
        // Fix for FFmpeg.wasm
        config.resolve.fallback = {
            ...config.resolve.fallback,
            fs: false,
            path: false,
            crypto: false,
        };

        // Ignore dynamic require warnings for FFmpeg
        config.module = {
            ...config.module,
            exprContextCritical: false,
        };

        return config;
    },
};

export default nextConfig;