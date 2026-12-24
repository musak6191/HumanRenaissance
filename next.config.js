/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a deployable static site in `out/` when running `next build`.
  output: "export",
  async rewrites() {
    if (process.env.NODE_ENV !== "development") {
      return [];
    }

    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:3000/api/:path*",
      },
    ];
  },
};

export default nextConfig;
