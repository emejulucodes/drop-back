import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@dropback/shared"],
  // Stops `next dev` writing its own AGENTS.md here. Ours is at the top level.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
