// Configurable auth gate for the /mcp endpoint. Returns a 401 Response when the
// request must be rejected, or null when it may proceed. Pure and framework-free
// so the security decision is unit-testable without the Workers runtime.
//
//   AUTH_MODE=none   (default) — public, read-only tool
//   AUTH_MODE=bearer          — require `Authorization: Bearer <AUTH_TOKEN>`
//   AUTH_MODE=oauth           — documented swap (see README); wrap with OAuthProvider

export function checkAuth(env: Env, request: Request): Response | null {
  if ((env.AUTH_MODE ?? "none").toLowerCase() !== "bearer") return null;

  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!env.AUTH_TOKEN || token !== env.AUTH_TOKEN) {
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }
  return null;
}
