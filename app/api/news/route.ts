import { cacheLife } from "next/cache";
import { loadNews } from "@/lib/news-load";

export async function GET() {
  const snapshot = await getCachedNews();
  return Response.json(snapshot, {
    status: snapshot.items.length > 0 ? 200 : 503,
  });
}

async function getCachedNews() {
  "use cache";
  cacheLife("minutes");
  return loadNews();
}
