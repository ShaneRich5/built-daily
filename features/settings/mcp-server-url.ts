export const PRODUCTION_MCP_URL =
  "https://builtdaily.devcorestudios.com/api/mcp";

/** Keep local test ports, but never copy a deployment alias into an assistant. */
export function mcpServerUrl(location?: Pick<Location, "hostname" | "origin">) {
  if (
    location &&
    ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
  ) {
    return `${location.origin}/api/mcp`;
  }
  return PRODUCTION_MCP_URL;
}
