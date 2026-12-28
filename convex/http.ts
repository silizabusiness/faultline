import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, components } from "./_generated/api";
import { registerStaticRoutes } from "@convex-dev/static-hosting";

const http = httpRouter();

http.route({
  path: "/api/health",
  method: "GET",
  handler: httpAction(async () => {
    return new Response(
      JSON.stringify({
        service: "faultline",
        status: "ok",
        timestamp: new Date().toISOString(),
        components: [
          "@convex-dev/static-hosting",
          "@convex-dev/rate-limiter",
          "@convex-dev/aggregate",
          "@convex-dev/workpool",
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }),
});

http.route({
  pathPrefix: "/api/certificate/",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const certId = url.pathname.replace("/api/certificate/", "").trim();
    if (!certId) {
      return new Response(JSON.stringify({ error: "Missing certificate id" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
    const cert = await ctx.runQuery(api.cascade.getCertificateById, { certId });
    if (!cert) {
      return new Response(JSON.stringify({ error: "Certificate not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(cert.payloadJson, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=300",
      },
    });
  }),
});

http.route({
  path: "/api/probe",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    try {
      const body = (await request.json()) as {
        roomCode?: string;
        nodeId?: string;
        latencyMs?: number;
        errorRate?: number;
      };
      if (!body.roomCode || !body.nodeId) {
        return new Response(JSON.stringify({ error: "roomCode and nodeId required" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }
      await ctx.runMutation(api.rooms.updateNodeFault, {
        roomCode: body.roomCode,
        nodeId: body.nodeId,
        kind: (body.errorRate ?? 0) >= 0.8 ? "sever" : "latency",
        addedLatencyMs: body.latencyMs ?? 1200,
        errorRate: body.errorRate ?? 0.25,
      });
      return new Response(JSON.stringify({ accepted: true, roomCode: body.roomCode, nodeId: body.nodeId }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err) }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
  }),
});

// Serves the compiled Vite + Three.js studio SPA directly from Convex static hosting
registerStaticRoutes(http, components.staticHosting);

export default http;
