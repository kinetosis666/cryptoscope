import { loadTopCoins } from "@/lib/market/top-coins";

export async function GET() {
  const snapshot = await loadTopCoins();
  return Response.json(snapshot, {
    status: snapshot.coins.length > 0 ? 200 : 503,
  });
}
