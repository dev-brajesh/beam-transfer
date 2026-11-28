import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The libSQL client (Turso) has an optional native dependency. Load it from
  // node_modules at runtime instead of bundling it, as required on Vercel.
  serverExternalPackages: ["@libsql/client"],
  // Development only: lets `next dev` be opened through other hostnames, such
  // as a tunnel or preview URL. Production builds ignore this setting.
  allowedDevOrigins: ["*"],
};

export default nextConfig;
