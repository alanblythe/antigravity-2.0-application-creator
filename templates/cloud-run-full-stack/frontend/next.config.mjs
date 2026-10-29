/** @type {import('next').NextConfig} */
const isStaticExport = process.env.NEXT_OUTPUT_MODE === "export";
const backendOrigin = process.env.BACKEND_ORIGIN || "http://127.0.0.1:{{PORT}}";

const nextConfig = {
  reactStrictMode: true,
  ...(isStaticExport
    ? {
        output: "export",
        images: { unoptimized: true },
      }
    : {
        async rewrites() {
          return [
            {
              source: "/api/:path*",
              destination: `${backendOrigin}/api/:path*`,
            },
            {
              source: "/healthz",
              destination: `${backendOrigin}/healthz`,
            },
          ];
        },
      }),
};

export default nextConfig;
