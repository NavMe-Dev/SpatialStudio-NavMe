
/**
 * MultiSet API proxy for SpaceCheck dashboard (2D/3D).
 *
 * Supported endpoints:
 * POST /functions/v1/multiset-proxy?_path=/v1/m2m/token
 * GET  /functions/v1/multiset-proxy?_path=/v1/file&key=...
 * POST /functions/v1/multiset-proxy/v1/m2m/token
 *
 * Supports both:
 *   X-Multiset-Authorization
 *   X-Multiset-Auth
 *
 * Supabase Authorization/apikey headers are used for the
 * Supabase gateway. Multiset credentials are forwarded upstream.
 */

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MULTISET_ORIGIN = "https://api.multiset.ai";

const defaultCorsHeaders: Record<string, string> = {
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, accept, x-multiset-authorization, x-multiset-auth",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

function extractPathAndSearch(
  reqUrl: URL,
): { path: string; search: string } | null {
  const qp = reqUrl.searchParams.get("_path");

  if (qp && qp.trim()) {
    const path = qp.startsWith("/") ? qp : `/${qp}`;

    const params = new URLSearchParams(reqUrl.searchParams);
    params.delete("_path");

    const rest = params.toString();

    return {
      path,
      search: rest ? `?${rest}` : "",
    };
  }

  const marker = "/multiset-proxy";
  let path = reqUrl.pathname;

  const idx = path.indexOf(marker);

  if (idx >= 0) {
    path = path.slice(idx + marker.length) || "/";
  }

  if (!path.startsWith("/")) {
    path = `/${path}`;
  }

  if (path === "/") {
    return null;
  }

  return {
    path,
    search: reqUrl.search,
  };
}

function isAllowedPath(path: string): boolean {
  return path.startsWith("/v1/");
}

function multisetAuthorization(req: Request): string | null {
  // Preferred header.
  const dedicated = req.headers
    .get("X-Multiset-Authorization")
    ?.trim();

  if (dedicated) {
    return dedicated;
  }

  // Backward compatibility with the SpaceCheck frontend.
  const legacy = req.headers
    .get("X-Multiset-Auth")
    ?.trim();

  if (legacy) {
    return legacy;
  }

  // Support a direct Multiset Basic/Bearer Authorization header.
  const auth = req.headers.get("Authorization")?.trim();

  if (auth?.startsWith("Basic ") || auth?.startsWith("Bearer ")) {
    return auth;
  }

  // Do not forward the Supabase publishable key as Multiset auth.
  return null;
}

const allowedOrigins = new Set([
  "https://dashboard.navme.space",
  "https://spacecheck.navme.space",
  "https://spatialstudio.navme.space",
  "https://navme-dashboard.onrender.com",
  "https://spatialstudio-navme.onrender.com",
]);

Deno.serve(async (req: Request) => {
  const corsHeaders: Record<string, string> = { ...defaultCorsHeaders };
  const origin = req.headers.get("Origin");
  if (origin && allowedOrigins.has(origin)) {
    corsHeaders["Access-Control-Allow-Origin"] = origin;
  }

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}


  // Handle browser CORS preflight before parsing the body.
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: corsHeaders,
    });
  }

  try {
    const reqUrl = new URL(req.url);
    const extracted = extractPathAndSearch(reqUrl);

    if (!extracted || !isAllowedPath(extracted.path)) {
      return json(400, {
        error:
          "Invalid path. Use ?_path=/v1/... or /functions/v1/multiset-proxy/v1/...",
      });
    }

    // Forward the request to the Multiset API.
    const target =
      `${MULTISET_ORIGIN}${extracted.path}${extracted.search}`;

    const headers = new Headers();

    const auth = multisetAuthorization(req);

    if (auth) {
      headers.set("Authorization", auth);
    }

    headers.set(
      "Accept",
      req.headers.get("Accept") || "application/json",
    );

    const contentType = req.headers.get("Content-Type");

    if (contentType) {
      headers.set("Content-Type", contentType);
    }

    const init: RequestInit = {
      method: req.method,
      headers,
      redirect: "error",
    };

    if (req.method !== "GET" && req.method !== "HEAD") {
      init.body = await req.arrayBuffer();
    }

    const upstream = await fetch(target, init);

    const outHeaders = new Headers(corsHeaders);
    const upstreamContentType =
      upstream.headers.get("Content-Type");

    if (upstreamContentType) {
      outHeaders.set("Content-Type", upstreamContentType);
    }

    outHeaders.set("Cache-Control", "no-store");

    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (err) {
    const message = err instanceof Error
      ? err.message
      : String(err);

    console.error("[multiset-proxy] Request failed:", message);

    return json(502, {
      error: "Multiset proxy request failed",
    });
  }
});
