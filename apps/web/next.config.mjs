import path from "node:path";
import { fileURLToPath } from "node:url";
// Metadata is static and inexpensive. Include it in the initial head for every
// client so canonical and share tags never depend on JavaScript relocation.
// Load the same Node WebSocket implementation used by the standalone collector.
const nextConfig = { serverExternalPackages: ["ws"], htmlLimitedBots: /.*/, reactStrictMode: true, outputFileTracingRoot: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..") };
export default nextConfig;
