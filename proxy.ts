export function proxy() {
  return new Response("Website temporarily unavailable", {
    status: 503,
    headers: { "Cache-Control": "no-store" },
  });
}
