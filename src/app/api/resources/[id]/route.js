// Next.js transport adapter. Business logic lives in backend/api.
export { GET, PATCH, DELETE } from "@backend/api/resources/[id]/route.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
