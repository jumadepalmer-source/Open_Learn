// Next.js transport adapter. Business logic lives in backend/api.
export {
  GET,
  DELETE,
} from "@backend/api/assistant/conversations/[id]/route.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
