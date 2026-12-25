import jwt from "jsonwebtoken";

export const GENIE_CHAT_PROOF_HEADER = "x-genie-chat-proof";
const CHAT_PROOF_TYP = "genie_chat_session";

function resolveSecret(explicitSecret?: string): string | null {
  const secret = explicitSecret ?? process.env.JWT_SECRET;
  return secret && secret.trim().length > 0 ? secret : null;
}

export function signGenieChatProof(
  input: { userId: string; conversationId: string },
  explicitSecret?: string
): string {
  const secret = resolveSecret(explicitSecret);
  if (!secret) {
    throw new Error("JWT_SECRET is not configured for Genie Chat session proof.");
  }
  return jwt.sign(
    {
      sub: input.userId,
      cid: input.conversationId,
      typ: CHAT_PROOF_TYP
    },
    secret,
    { expiresIn: "15m" }
  );
}

export function verifyGenieChatProof(
  headerValue: string | string[] | undefined,
  expectedUserId: string,
  explicitSecret?: string
): { conversationId: string } | null {
  const token = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const secret = resolveSecret(explicitSecret);
  if (!token || !secret) {
    return null;
  }

  try {
    const payload = jwt.verify(token.trim(), secret);
    if (
      typeof payload !== "object" ||
      payload === null ||
      payload.typ !== CHAT_PROOF_TYP ||
      payload.sub !== expectedUserId ||
      typeof payload.cid !== "string" ||
      payload.cid.trim().length === 0
    ) {
      return null;
    }
    return { conversationId: payload.cid };
  } catch {
    return null;
  }
}
