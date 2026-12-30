const COINBASE_PUBLIC_BASE = "https://api.coinbase.com/api/v3/brokerage/market";

const ALLOWED_PATH = /^(products|products\/[A-Z0-9]+-[A-Z0-9]+|products\/[A-Z0-9]+-[A-Z0-9]+\/candles)$/;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") ?? "";
  if (!ALLOWED_PATH.test(path)) {
    return Response.json({ error: "Unsupported Coinbase market path." }, { status: 400 });
  }

  const upstream = new URL(`${COINBASE_PUBLIC_BASE}/${path}`);
  for (const [key, value] of url.searchParams.entries()) {
    if (key !== "path") {
      upstream.searchParams.set(key, value);
    }
  }

  const response = await fetch(upstream, { cache: "no-store" });
  const body = await response.text();
  return new Response(body, {
    status: response.status,
    headers: {
      "Content-Type": response.headers.get("Content-Type") ?? "application/json",
    },
  });
}
