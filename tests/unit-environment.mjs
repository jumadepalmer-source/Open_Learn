// Unit checks use controlled cache doubles. A developer's or CI runner's live
// Redis URL must neither share test values nor leave an open network socket.
// Real Redis and database integration are exercised by ci-smoke and the
// dedicated Redis/browser integration scripts in separate processes.
process.env.REDIS_URL = "";
process.env.CHAT_SESSION_STORE = "memory";
