import { api } from "@backend/lib/api";
import { listInvitations, createInvitation } from "@backend/lib/invitations";
export const GET = api(listInvitations);
export const POST = api(createInvitation);
