import type { ReactNode } from "react";
import { pageMetadata } from "@/lib/seo";
export const metadata = pageMetadata("/connect", "Connect to Rarebird’s Market MCP Server & API", "Connect your AI assistant or application to Rarebird’s stock and crypto evidence. Choose MCP or REST and copy a working connection example.");
export default function ConnectLayout({ children }: { children: ReactNode }) { return children; }
