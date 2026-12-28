"use node";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import { AssemblyAI } from "assemblyai";
import { rateLimiter } from "./components";
import type { ParsedVoiceCommand } from "../src/shared/types";

export const executeVoiceOrTextCommand = action({
  args: {
    roomCode: v.string(),
    transcript: v.optional(v.string()),
    audioBase64: v.optional(v.string()),
  },
  handler: async (ctx, { roomCode, transcript, audioBase64 }): Promise<{ provider: "assemblyai" | "command_bar"; parsed: ParsedVoiceCommand }> => {
    const code = roomCode.toUpperCase();
    await rateLimiter.limit(ctx, "voiceCommand", { key: code, throws: true });

    let finalTranscript = transcript?.trim() ?? "";
    let provider: "assemblyai" | "command_bar" = "command_bar";

    if (!finalTranscript && audioBase64) {
      const apiKey = process.env.ASSEMBLYAI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "ASSEMBLYAI_API_KEY is not configured on this Convex deployment. Use the typed command bar or add your AssemblyAI key."
        );
      }
      const client = new AssemblyAI({ apiKey });
      const buffer = Buffer.from(audioBase64, "base64");
      const uploadUrl = await client.files.upload(buffer);
      const transcribed = await client.transcripts.transcribe({
        audio: uploadUrl,
      });
      if (transcribed.status === "error" || !transcribed.text) {
        throw new Error(transcribed.error ?? "AssemblyAI transcription returned empty text.");
      }
      finalTranscript = transcribed.text.trim();
      provider = "assemblyai";
    }

    if (!finalTranscript) {
      throw new Error("No voice audio or text command provided.");
    }

    const parsed: ParsedVoiceCommand = await ctx.runMutation(internal.maintenance.recordVoiceCommand, {
      roomCode: code,
      transcript: finalTranscript,
      provider,
    });

    // Apply parsed incident command atomically to the live Convex room
    if (parsed.action === "sever" && parsed.targetNodeId) {
      await ctx.runMutation(api.rooms.updateNodeFault, {
        roomCode: code,
        nodeId: parsed.targetNodeId,
        kind: "sever",
        addedLatencyMs: 1800,
        errorRate: 0.98,
      });
    } else if (parsed.action === "latency" && parsed.targetNodeId) {
      await ctx.runMutation(api.rooms.updateNodeFault, {
        roomCode: code,
        nodeId: parsed.targetNodeId,
        kind: "latency",
        addedLatencyMs: parsed.latencyMs ?? 1400,
        errorRate: 0.28,
      });
    } else if (parsed.action === "saturation" && parsed.targetNodeId) {
      await ctx.runMutation(api.rooms.updateNodeFault, {
        roomCode: code,
        nodeId: parsed.targetNodeId,
        kind: "saturation",
        addedLatencyMs: parsed.latencyMs ?? 1100,
        errorRate: 0.45,
      });
    } else if (parsed.action === "arm_breaker" && parsed.targetNodeId) {
      await ctx.runMutation(api.rooms.updateNodeDefense, {
        roomCode: code,
        nodeId: parsed.targetNodeId,
        circuitBreaker: true,
        retryBudgetCap: true,
        loadShedding: true,
      });
    } else if (parsed.action === "harden_all") {
      await ctx.runMutation(api.rooms.hardenAllNodes, {
        roomCode: code,
        enabled: true,
      });
    } else if (parsed.action === "run_drill") {
      await ctx.runMutation(api.cascade.startDrill, {
        roomCode: code,
        mode: "custom",
      });
    } else if (parsed.action === "reset") {
      const roomData = await ctx.runQuery(api.rooms.getRoom, { code });
      if (roomData?.room) {
        await ctx.runMutation(api.rooms.setRoomBlueprint, {
          roomCode: code,
          blueprintJson: roomData.room.blueprintJson,
        });
      }
    }

    return { provider, parsed };
  },
});
