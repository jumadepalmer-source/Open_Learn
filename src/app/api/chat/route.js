// Next.js transport adapter. Business logic lives in backend/api.
export { POST } from "@backend/api/chat/route.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
