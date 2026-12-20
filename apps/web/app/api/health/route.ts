import { getHealth } from "../../../lib/server.ts";

/** For our monitor, and for anybody else. 503 if something does not work. */
export async function GET(): Promise<Response> {
  const { checkedAt, checks, state } = await getHealth();
  return Response.json(
    { state, checked_at: checkedAt, checks },
    {
      status: state === "broken" ? 503 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
