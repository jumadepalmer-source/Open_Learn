import { createHash, randomUUID } from "node:crypto";
export const replyReference = (id) =>
  createHash("sha256").update(id).digest("hex");
const error = (status, message) =>
  Object.assign(new Error(message), { status });
const assistantFor = (user) =>
  user.role === "admin" || user.role === "super_admin" ? "atlas" : "cyiper";
const belongsToAssistant = (conversation, user) =>
  (conversation.assistant || "cyiper") === assistantFor(user);
export class TemporaryConversationStore {
  constructor({
    clock = Date.now,
    idleMs = 1800000,
    maxSessions = 200,
    maxCharacters = 4000000,
  } = {}) {
    this.clock = clock;
    this.idleMs = idleMs;
    this.maxSessions = maxSessions;
    this.maxCharacters = maxCharacters;
    this.sessions = new Map();
  }
  key(user) {
    if (!user.sessionId)
      throw error(401, "Sign in again to start a private assistant session.");
    return `${user.id}:${user.sessionId}`;
  }
  clearBucket(key) {
    const bucket = this.sessions.get(key);
    if (bucket)
      for (const conversation of bucket.conversations.values())
        conversation.abort?.abort();
    this.sessions.delete(key);
  }
  sweep() {
    const now = this.clock();
    for (const [key, bucket] of this.sessions)
      if (bucket.expiresAt <= now) this.clearBucket(key);
  }
  bucket(user, create = true) {
    this.sweep();
    const key = this.key(user);
    let bucket = this.sessions.get(key);
    if (!bucket && create) {
      while (this.sessions.size >= this.maxSessions)
        this.clearBucket(this.sessions.keys().next().value);
      bucket = {
        userId: user.id,
        sessionId: user.sessionId,
        expiresAt: 0,
        conversations: new Map(),
      };
      this.sessions.set(key, bucket);
    }
    if (bucket)
      bucket.expiresAt = Math.min(
        user.sessionExpiresAt || Infinity,
        this.clock() + this.idleMs,
      );
    return bucket;
  }
  list(user) {
    return [...this.bucket(user).conversations.values()]
      .filter((conversation) => belongsToAssistant(conversation, user))
      .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  get(user, id) {
    const conversation = this.bucket(user, false)?.conversations.get(id);
    if (!conversation || !belongsToAssistant(conversation, user))
      throw error(
        404,
        "This temporary conversation is unavailable. Start a new chat.",
      );
    return structuredClone({
      id: conversation.id,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      receiving:
        !!conversation.leaseId && conversation.leaseUntil > this.clock(),
      messages: conversation.messages,
    });
  }
  response(user, reference) {
    if (!/^[a-f0-9]{64}$/.test(reference || ""))
      throw error(404, "This temporary response is no longer available.");
    const bucket = this.bucket(user, false);
    for (const conversation of bucket?.conversations.values() || []) {
      if (!belongsToAssistant(conversation, user)) continue;
      const message = conversation.messages.find(
        (item) =>
          item.role === "assistant" &&
          item.status === "complete" &&
          item.replyRef === reference,
      );
      if (message)
        return {
          conversation: this.get(user, conversation.id),
          messageId: message.id,
        };
    }
    throw error(
      404,
      "This temporary response is no longer available. Start a new chat when you’re ready.",
    );
  }
  begin(user, id, message) {
    const bucket = this.bucket(user);
    let conversation = id ? bucket.conversations.get(id) : null;
    if (id && (!conversation || !belongsToAssistant(conversation, user)))
      throw error(
        404,
        "This temporary conversation is unavailable. Start a new chat.",
      );
    if (conversation?.leaseId && conversation.leaseUntil > this.clock())
      throw error(409, "This conversation is already receiving a response.");
    if (!conversation) {
      if (bucket.conversations.size >= 12)
        throw error(
          429,
          "You have several temporary chats open. Clear one before starting another.",
        );
      const now = new Date(this.clock()).toISOString();
      conversation = {
        id: randomUUID(),
        assistant: assistantFor(user),
        title: message.slice(0, 70),
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      bucket.conversations.set(conversation.id, conversation);
    }
    if (conversation.messages.length >= 100)
      throw error(
        429,
        "This conversation is full. Start a new chat to continue.",
      );
    const history = conversation.messages
      .filter((item) => item.status === "complete")
      .slice(-16)
      .map(({ role, content }) => ({ role, content: content.slice(0, 12000) }));
    conversation.abort?.abort();
    conversation.leaseId = randomUUID();
    conversation.leaseUntil = this.clock() + 120000;
    conversation.messages.push({
      id: randomUUID(),
      role: "user",
      content: message,
      status: "complete",
      createdAt: new Date(this.clock()).toISOString(),
    });
    conversation.updatedAt = new Date(this.clock()).toISOString();
    return { id: conversation.id, leaseId: conversation.leaseId, history };
  }
  attach(user, id, leaseId, abort) {
    const conversation = this.bucket(user, false)?.conversations.get(id);
    if (
      !conversation ||
      !belongsToAssistant(conversation, user) ||
      conversation.leaseId !== leaseId
    ) {
      abort.abort();
      return false;
    }
    conversation.abort = abort;
    return true;
  }
  finish(user, id, leaseId, message) {
    const bucket = this.bucket(user, false),
      conversation = bucket?.conversations.get(id);
    if (
      !conversation ||
      !belongsToAssistant(conversation, user) ||
      conversation.leaseId !== leaseId
    )
      return null;
    const record = {
      id: randomUUID(),
      role: "assistant",
      ...message,
      content: String(message.content || "").slice(0, 60000),
      createdAt: new Date(this.clock()).toISOString(),
    };
    record.replyRef = replyReference(record.id);
    conversation.messages.push(record);
    conversation.updatedAt = record.createdAt;
    conversation.leaseId = null;
    conversation.leaseUntil = 0;
    conversation.abort = null;
    let sessionSize = conversation.messages.reduce(
      (sum, item) => sum + item.content.length,
      0,
    );
    while (sessionSize > 250000 && conversation.messages.length > 4) {
      sessionSize -= conversation.messages[0].content.length;
      conversation.messages.shift();
    }
    this.enforceBudget();
    return record.id;
  }
  enforceBudget() {
    let total = 0;
    for (const bucket of this.sessions.values())
      for (const conversation of bucket.conversations.values())
        for (const message of conversation.messages)
          total += message.content.length;
    if (total <= this.maxCharacters) return;
    const candidates = [...this.sessions]
      .flatMap(([key, bucket]) =>
        [...bucket.conversations.values()]
          .filter((item) => !item.leaseId)
          .map((conversation) => ({ key, conversation })),
      )
      .sort((a, b) =>
        a.conversation.updatedAt.localeCompare(b.conversation.updatedAt),
      );
    for (const { key, conversation } of candidates) {
      if (total <= this.maxCharacters) break;
      this.sessions.get(key)?.conversations.delete(conversation.id);
      total -= conversation.messages.reduce(
        (sum, item) => sum + item.content.length,
        0,
      );
    }
  }
  remove(user, id) {
    const bucket = this.bucket(user, false);
    const conversation = bucket?.conversations.get(id);
    if (!conversation || !belongsToAssistant(conversation, user))
      throw error(404, "Conversation not found.");
    if (conversation.leaseId && conversation.leaseUntil > this.clock())
      throw error(
        409,
        "Stop the current response before deleting this conversation.",
      );
    bucket.conversations.delete(id);
  }
  clear(user) {
    const bucket = this.bucket(user, false);
    if (!bucket) return;
    const conversations = [...bucket.conversations.values()].filter((item) =>
      belongsToAssistant(item, user),
    );
    for (const conversation of conversations)
      if (conversation.leaseId && conversation.leaseUntil > this.clock())
        throw error(
          409,
          "Stop the current response before clearing your chats.",
        );
    for (const conversation of conversations)
      bucket.conversations.delete(conversation.id);
  }
  purgeSession(userId, sessionId) {
    if (sessionId) this.clearBucket(`${userId}:${sessionId}`);
  }
  purgeUser(userId) {
    for (const [key, bucket] of this.sessions)
      if (bucket.userId === userId) this.clearBucket(key);
  }
}
export const temporaryConversations =
  globalThis.openlearnTemporaryConversations ??
  new TemporaryConversationStore();
if (!globalThis.openlearnTemporaryConversations) {
  globalThis.openlearnTemporaryConversations = temporaryConversations;
  const timer = setInterval(() => temporaryConversations.sweep(), 60000);
  timer.unref?.();
}
