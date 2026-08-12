// Environment bindings for the Worker. Extend as you add bindings.
interface Env {
  /** Auth strategy for the /mcp endpoint: "none" | "bearer" | "oauth". */
  AUTH_MODE?: string;
  /** Shared secret required when AUTH_MODE=bearer. Set via `wrangler secret put AUTH_TOKEN`. */
  AUTH_TOKEN?: string;
}
