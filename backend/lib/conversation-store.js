import { temporaryConversations as memory } from "./temporary-conversations.js";
import { RedisConversationStore } from "./redis-conversations.js";
import { redisClient } from "./data-cache.js";
export { replyReference } from "./temporary-conversations.js";
const shared =
  process.env.VERCEL === "1" || process.env.CHAT_SESSION_STORE === "redis";
export const temporaryConversations = shared
  ? (globalThis.__openlearnSharedConversations ||= new RedisConversationStore({
      getRedis: redisClient,
    }))
  : memory;
