import { api } from "@backend/lib/api";
import { viewInvitation, acceptInvitation } from "@backend/lib/invitations";
export const GET = api(viewInvitation);
export const POST = api(acceptInvitation);
