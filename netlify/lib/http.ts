import type { DecodedIdToken } from "firebase-admin/auth";
import {
  allowedFrontendOrigins,
  booleanEnvironment,
} from "./env.js";
import { serverAppCheck, serverAuth } from "./firebaseAdmin.js";

const MAX_JSON_BYTES = 128 * 1024;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface IdentityVerifier {
  verifyIdToken(token: string): Promise<Pick<DecodedIdToken, "uid">>;
  verifyAppCheckToken(
    token: string,
    options?: { consume?: boolean },
  ): Promise<{ alreadyConsumed?: boolean }>;
}

function defaultIdentityVerifier(): IdentityVerifier {
  return {
    verifyIdToken: (token) => serverAuth().verifyIdToken(token),
    verifyAppCheckToken: (token, options) =>
      serverAppCheck().verifyToken(token, options),
  };
}

export function corsHeaders(origin: string | null) {
  const normalizedOrigin = origin?.replace(/\/$/, "") ?? "";
  if (!normalizedOrigin || !allowedFrontendOrigins().includes(normalizedOrigin))
    return null;
  return {
    "access-control-allow-origin": normalizedOrigin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers":
      "Authorization, Content-Type, X-Firebase-AppCheck",
    "access-control-max-age": "600",
    vary: "Origin",
  };
}

export function preflightResponse(request: Request) {
  if (request.method !== "OPTIONS") return null;
  const headers = corsHeaders(request.headers.get("origin"));
  return headers
    ? new Response(null, { status: 204, headers })
    : errorResponse(
        new ApiError(403, "origin-not-allowed", "This website origin is not authorized."),
      );
}

export function enforceRequestOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  const headers = corsHeaders(origin);
  if (!headers)
    throw new ApiError(
      403,
      "origin-not-allowed",
      "This website origin is not authorized.",
    );
  return headers;
}

export async function parseJsonBody(request: Request) {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES)
    throw new ApiError(413, "request-too-large", "The request is too large.");
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > MAX_JSON_BYTES)
    throw new ApiError(413, "request-too-large", "The request is too large.");
  try {
    return JSON.parse(text || "{}") as unknown;
  } catch {
    throw new ApiError(400, "invalid-json", "The request body must be valid JSON.");
  }
}

export async function authenticateRequest(
  request: Request,
  options: { consumeAppCheckToken?: boolean } = {},
  verifier: IdentityVerifier = defaultIdentityVerifier(),
) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1])
    throw new ApiError(
      401,
      "unauthenticated",
      "A secure Firebase booking session is required.",
    );

  let identity: Pick<DecodedIdToken, "uid">;
  try {
    identity = await verifier.verifyIdToken(match[1]);
  } catch {
    throw new ApiError(
      401,
      "unauthenticated",
      "The Firebase booking session is invalid or expired.",
    );
  }

  if (booleanEnvironment("ENFORCE_APP_CHECK", true)) {
    const token = request.headers.get("x-firebase-appcheck");
    if (!token)
      throw new ApiError(
        401,
        "invalid-app-check",
        "A valid Firebase App Check token is required.",
      );
    try {
      const result = await verifier.verifyAppCheckToken(token, {
        consume: options.consumeAppCheckToken === true,
      });
      if (options.consumeAppCheckToken && result.alreadyConsumed)
        throw new Error("TOKEN_ALREADY_CONSUMED");
    } catch {
      throw new ApiError(
        401,
        "invalid-app-check",
        "The Firebase App Check token is invalid or expired.",
      );
    }
  }
  return identity;
}

export function jsonResponse(
  data: unknown,
  init: ResponseInit = {},
  cors: Record<string, string> = {},
) {
  return Response.json(data, {
    ...init,
    headers: {
      "cache-control": "no-store",
      ...cors,
      ...(init.headers ?? {}),
    },
  });
}

export function errorResponse(
  error: unknown,
  cors: Record<string, string> = {},
) {
  if (error instanceof ApiError)
    return jsonResponse(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      },
      { status: error.status },
      cors,
    );
  console.error("Payment API request failed", {
    errorName: error instanceof Error ? error.name : "unknown",
  });
  return jsonResponse(
    {
      error: {
        code: "internal",
        message: "The secure payment service is temporarily unavailable.",
      },
    },
    { status: 500 },
    cors,
  );
}
