// Next.js transport adapter. Business logic lives in backend/api.
export { PATCH, DELETE } from "@backend/api/categories/[id]/route.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
