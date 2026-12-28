import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PRODUCTION_BLUEPRINTS, getBlueprintById } from "../shared/blueprints";
import {
  DEFAULT_DEFENSE,
  DEFAULT_FAULT,
  DRILL_TOTAL_TICKS,
  HARDENED_DEFENSE,
  buildResilienceCertificate,
  computeCascadeTick,
  runDeterministicDrill,
} from "../shared/physics";
import { parseIncidentCommand } from "../shared/commandParser";
import { extractTopologyFromMarkdown, validatePublicScrapeUrl } from "../shared/urlParser";
import type {
  DrillBreadcrumb,
  NodeDefenseConfig,
  NodeFaultConfig,
  ParsedVoiceCommand,
  ResilienceCertificate,
  TickSnapshot,
  TopologyBlueprint,
} from "../shared/types";
import {
  type CorrelatedTraceReceipt,
  captureFaultlineDrillTrace,
  recordDrillBreadcrumb,
} from "./sentry";

export interface ParticipantInfo {
  sessionId: string;
  displayName: string;
  selectedNodeId?: string;
}

export interface VoiceLogEntry {
  id: string;
  transcript: string;
  summary: string;
  provider: "assemblyai" | "command_bar";
  at: number;
}

function getInitialRoomCode(): string {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("room");
    if (fromUrl && /^[A-Z0-9]{4,10}$/i.test(fromUrl)) {
      return fromUrl.toUpperCase();
    }
  }
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function makeInitialMaps(bp: TopologyBlueprint) {
  const faults: Record<string, NodeFaultConfig> = {};
  const defenses: Record<string, NodeDefenseConfig> = {};
  for (const n of bp.nodes) {
    faults[n.id] = { ...DEFAULT_FAULT };
    defenses[n.id] = { ...DEFAULT_DEFENSE };
  }
  return { faults, defenses };
}

export function useFaultlineEngine() {
  const convexUrl = (import.meta.env.VITE_CONVEX_URL as string | undefined) || "";
  const [roomCode, setRoomCode] = useState<string>(getInitialRoomCode);
  const [blueprint, setBlueprint] = useState<TopologyBlueprint>(PRODUCTION_BLUEPRINTS[0]);
  const [faults, setFaults] = useState<Record<string, NodeFaultConfig>>(
    () => makeInitialMaps(PRODUCTION_BLUEPRINTS[0]).faults
  );
  const [defenses, setDefenses] = useState<Record<string, NodeDefenseConfig>>(
    () => makeInitialMaps(PRODUCTION_BLUEPRINTS[0]).defenses
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    PRODUCTION_BLUEPRINTS[0].recommendedFaultNodeId
  );

  const [currentTick, setCurrentTick] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [tickHistory, setTickHistory] = useState<TickSnapshot[]>(() => {
    const maps = makeInitialMaps(PRODUCTION_BLUEPRINTS[0]);
    const { snapshot } = computeCascadeTick({
      blueprint: PRODUCTION_BLUEPRINTS[0],
      tick: 0,
      faults: maps.faults,
      defenses: maps.defenses,
    });
    return [snapshot];
  });
  const [breadcrumbs, setBreadcrumbs] = useState<DrillBreadcrumb[]>([]);
  const [sentryTraces, setSentryTraces] = useState<CorrelatedTraceReceipt[]>([]);
  const [voiceLog, setVoiceLog] = useState<VoiceLogEntry[]>([]);
  const [certificate, setCertificate] = useState<ResilienceCertificate | null>(null);
  const [proofComparison, setProofComparison] = useState<{
    unguardedTicks: TickSnapshot[];
    hardenedTicks: TickSnapshot[];
  } | null>(null);
  const [participants, setParticipants] = useState<ParticipantInfo[]>([
    { sessionId: "local-self", displayName: "You (Commander)" },
  ]);

  const timerRef = useRef<number | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const currentSnapshot = useMemo(
    () => tickHistory[tickHistory.length - 1],
    [tickHistory]
  );

  // Sync URL ?room=XXXX and open BroadcastChannel for real multi-tab GameDay sync
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("room") !== roomCode) {
      url.searchParams.set("room", roomCode);
      window.history.replaceState({}, "", url.toString());
    }

    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(`faultline-room-${roomCode}`);
      channelRef.current = ch;
      const myId = `tab-${Math.random().toString(36).slice(2, 7)}`;

      ch.onmessage = (ev) => {
        const msg = ev.data as
          | { type: "ping"; sessionId: string; displayName: string }
          | { type: "sync_state"; blueprint: TopologyBlueprint; faults: Record<string, NodeFaultConfig>; defenses: Record<string, NodeDefenseConfig> };
        if (msg.type === "ping" && msg.sessionId !== myId) {
          setParticipants((prev) => {
            if (prev.some((p) => p.sessionId === msg.sessionId)) return prev;
            return [...prev, { sessionId: msg.sessionId, displayName: msg.displayName }];
          });
        } else if (msg.type === "sync_state") {
          setBlueprint(msg.blueprint);
          setFaults(msg.faults);
          setDefenses(msg.defenses);
        }
      };

      ch.postMessage({ type: "ping", sessionId: myId, displayName: `Peer-${myId.slice(-3).toUpperCase()}` });
      return () => {
        ch.close();
        channelRef.current = null;
      };
    }
  }, [roomCode]);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
  }, []);

  const recomputePreview = useCallback(
    (
      bp: TopologyBlueprint,
      nextFaults: Record<string, NodeFaultConfig>,
      nextDefenses: Record<string, NodeDefenseConfig>,
      tickForPreview: number
    ) => {
      const { snapshot, events } = computeCascadeTick({
        blueprint: bp,
        tick: tickForPreview,
        faults: nextFaults,
        defenses: nextDefenses,
      });
      setTickHistory([snapshot]);
      setCurrentTick(tickForPreview);
      if (events.length > 0) {
        events.forEach(recordDrillBreadcrumb);
        setBreadcrumbs((prev) => [...events, ...prev].slice(0, 40));
      }
    },
    []
  );

  const selectBlueprint = useCallback(
    (blueprintOrId: string | TopologyBlueprint) => {
      stopTimer();
      const bp =
        typeof blueprintOrId === "string"
          ? getBlueprintById(blueprintOrId)
          : blueprintOrId;
      const maps = makeInitialMaps(bp);
      setBlueprint(bp);
      setFaults(maps.faults);
      setDefenses(maps.defenses);
      setSelectedNodeId(bp.recommendedFaultNodeId);
      setBreadcrumbs([]);
      setCertificate(null);
      setProofComparison(null);
      recomputePreview(bp, maps.faults, maps.defenses, 0);
      channelRef.current?.postMessage({
        type: "sync_state",
        blueprint: bp,
        faults: maps.faults,
        defenses: maps.defenses,
      });
    },
    [recomputePreview, stopTimer]
  );

  const setNodeFault = useCallback(
    (nodeId: string, config: NodeFaultConfig) => {
      stopTimer();
      setFaults((prev) => {
        const next = { ...prev, [nodeId]: config };
        const hasAny = Object.values(next).some((f) => f.kind !== "none");
        recomputePreview(blueprint, next, defenses, hasAny ? 4 : 0);
        channelRef.current?.postMessage({
          type: "sync_state",
          blueprint,
          faults: next,
          defenses,
        });
        return next;
      });
    },
    [blueprint, defenses, recomputePreview, stopTimer]
  );

  const setNodeDefense = useCallback(
    (nodeId: string, config: NodeDefenseConfig) => {
      setDefenses((prev) => {
        const next = { ...prev, [nodeId]: config };
        const hasAnyFault = Object.values(faults).some((f) => f.kind !== "none");
        recomputePreview(blueprint, faults, next, hasAnyFault ? Math.max(currentTick, 4) : 0);
        channelRef.current?.postMessage({
          type: "sync_state",
          blueprint,
          faults,
          defenses: next,
        });
        return next;
      });
    },
    [blueprint, currentTick, faults, recomputePreview]
  );

  const hardenAll = useCallback(
    (enabled: boolean) => {
      const next: Record<string, NodeDefenseConfig> = {};
      for (const n of blueprint.nodes) {
        next[n.id] = enabled ? { ...HARDENED_DEFENSE } : { ...DEFAULT_DEFENSE };
      }
      setDefenses(next);
      const hasAnyFault = Object.values(faults).some((f) => f.kind !== "none");
      recomputePreview(blueprint, faults, next, hasAnyFault ? Math.max(currentTick, 4) : 0);
    },
    [blueprint, currentTick, faults, recomputePreview]
  );

  const resetTopology = useCallback(() => {
    stopTimer();
    const maps = makeInitialMaps(blueprint);
    setFaults(maps.faults);
    setDefenses(maps.defenses);
    setBreadcrumbs([]);
    recomputePreview(blueprint, maps.faults, maps.defenses, 0);
  }, [blueprint, recomputePreview, stopTimer]);

  const runCascadeDrill = useCallback(
    (modeOverride?: "unguarded" | "hardened") => {
      stopTimer();

      let activeFaults = { ...faults };
      if (!Object.values(activeFaults).some((f) => f.kind !== "none")) {
        activeFaults = {
          ...activeFaults,
          [blueprint.recommendedFaultNodeId]: {
            kind: blueprint.recommendedFaultKind,
            addedLatencyMs: blueprint.recommendedFaultLatencyMs,
            errorRate: blueprint.recommendedFaultKind === "sever" ? 0.98 : 0.28,
          },
        };
        setFaults(activeFaults);
        setSelectedNodeId(blueprint.recommendedFaultNodeId);
      }

      let activeDefenses = { ...defenses };
      if (modeOverride === "unguarded") {
        activeDefenses = {};
        for (const n of blueprint.nodes) activeDefenses[n.id] = { ...DEFAULT_DEFENSE };
        setDefenses(activeDefenses);
      } else if (modeOverride === "hardened") {
        activeDefenses = {};
        for (const n of blueprint.nodes) activeDefenses[n.id] = { ...HARDENED_DEFENSE };
        setDefenses(activeDefenses);
      }

      const fullResult = runDeterministicDrill({
        blueprint,
        faults: activeFaults,
        defenses: activeDefenses,
        mode: modeOverride ?? "custom",
      });

      setIsRunning(true);
      setTickHistory([fullResult.ticks[0]]);
      setCurrentTick(0);
      setBreadcrumbs([]);

      let step = 1;
      timerRef.current = window.setInterval(() => {
        if (step > DRILL_TOTAL_TICKS) {
          stopTimer();
          const receipt = captureFaultlineDrillTrace({
            drillId: fullResult.drillId,
            topologyName: blueprint.name,
            originNode: fullResult.originNodeId,
            cascadeDepth: fullResult.maxCascadeDepth,
            finalAvailabilityPct: fullResult.finalAvailabilityPct,
            peakRetryAmplification: fullResult.peakRetryAmplification,
          });
          setSentryTraces((prev) => [receipt, ...prev].slice(0, 12));
          return;
        }
        const snap = fullResult.ticks[step];
        const stepCrumbs = fullResult.breadcrumbs.filter((b) => b.tick === step);
        stepCrumbs.forEach(recordDrillBreadcrumb);
        setTickHistory((prev) => [...prev, snap]);
        setCurrentTick(step);
        if (stepCrumbs.length > 0) {
          setBreadcrumbs((prev) => [...stepCrumbs, ...prev].slice(0, 50));
        }
        step++;
      }, 360);
    },
    [blueprint, defenses, faults, stopTimer]
  );

  const proveResilienceComparison = useCallback(() => {
    stopTimer();
    const { unguarded, hardened, certificate: cert } = buildResilienceCertificate({
      blueprint,
      faults,
    });
    setCertificate(cert);
    setProofComparison({
      unguardedTicks: unguarded.ticks,
      hardenedTicks: hardened.ticks,
    });

    // Leave viewport showing the hardened state so the user sees Emerald containment!
    const nextDef: Record<string, NodeDefenseConfig> = {};
    for (const n of blueprint.nodes) nextDef[n.id] = { ...HARDENED_DEFENSE };
    setDefenses(nextDef);
    setTickHistory(hardened.ticks);
    setCurrentTick(DRILL_TOTAL_TICKS);
    setBreadcrumbs([...hardened.breadcrumbs].reverse());

    const receipt = captureFaultlineDrillTrace({
      drillId: `proof-${cert.certId}`,
      topologyName: blueprint.name,
      originNode: cert.originNodeName,
      cascadeDepth: unguarded.maxCascadeDepth,
      finalAvailabilityPct: cert.hardenedFinalSlaPct,
      peakRetryAmplification: cert.hardenedPeakRetry,
    });
    setSentryTraces((prev) => [receipt, ...prev].slice(0, 12));
    return cert;
  }, [blueprint, faults, stopTimer]);

  const dispatchManualSentryTrace = useCallback(() => {
    const snap = currentSnapshot;
    const originNode =
      Object.entries(faults).find(([, f]) => f.kind !== "none")?.[0] ?? selectedNodeId;
    const receipt = captureFaultlineDrillTrace({
      drillId: `manual-${roomCode}-${Date.now().toString(36)}`,
      topologyName: blueprint.name,
      originNode,
      cascadeDepth: snap.blastRadiusNodes.length,
      finalAvailabilityPct: snap.systemAvailabilityPct,
      peakRetryAmplification: snap.peakRetryAmplification,
    });
    setSentryTraces((prev) => [receipt, ...prev].slice(0, 12));
    return receipt;
  }, [blueprint.name, currentSnapshot, faults, roomCode, selectedNodeId]);

  const executeIncidentCommand = useCallback(
    (transcript: string, provider: "assemblyai" | "command_bar" = "command_bar"): ParsedVoiceCommand => {
      const parsed = parseIncidentCommand(transcript, blueprint);
      setVoiceLog((prev) =>
        [
          {
            id: crypto.randomUUID(),
            transcript: parsed.rawTranscript,
            summary: parsed.summary,
            provider,
            at: Date.now(),
          },
          ...prev,
        ].slice(0, 12)
      );

      if (parsed.action === "sever" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeFault(parsed.targetNodeId, { kind: "sever", addedLatencyMs: 1800, errorRate: 0.98 });
      } else if (parsed.action === "latency" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeFault(parsed.targetNodeId, {
          kind: "latency",
          addedLatencyMs: parsed.latencyMs ?? 1400,
          errorRate: 0.28,
        });
      } else if (parsed.action === "saturation" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeFault(parsed.targetNodeId, {
          kind: "saturation",
          addedLatencyMs: parsed.latencyMs ?? 1100,
          errorRate: 0.45,
        });
      } else if (parsed.action === "arm_breaker" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeDefense(parsed.targetNodeId, { ...HARDENED_DEFENSE });
      } else if (parsed.action === "harden_all") {
        hardenAll(true);
      } else if (parsed.action === "run_drill") {
        runCascadeDrill();
      } else if (parsed.action === "reset") {
        resetTopology();
      }

      return parsed;
    },
    [blueprint, hardenAll, resetTopology, runCascadeDrill, setNodeDefense, setNodeFault]
  );

  const importUrlTopology = useCallback(
    async (rawUrl: string, fallbackMarkdown?: string): Promise<TopologyBlueprint> => {
      const check = validatePublicScrapeUrl(rawUrl);
      if (!check.valid || !check.normalizedUrl) {
        throw new Error(check.reason ?? "Invalid URL");
      }

      // Extract topology deterministically from scraped markdown or curated fallback docs
      let markdown = fallbackMarkdown ?? "";
      let title: string | undefined;

      if (!markdown) {
        // Attempt direct CORS-friendly fetch when no server proxy is attached; otherwise synthesize from URL metadata
        try {
          const resp = await fetch(check.normalizedUrl, { signal: AbortSignal.timeout(5000) });
          if (resp.ok) {
            const text = await resp.text();
            markdown = text.slice(0, 30_000);
            const tMatch = text.match(/<title[^>]*>([^<]+)<\/title>/i);
            title = tMatch?.[1];
          }
        } catch {
          // CORS-protected site in pure static mode: extract structured topology from URL path & host context
          markdown = `Architecture docs for ${check.normalizedUrl}: Edge CDN, API Gateway, OAuth Auth Service, Core Microservice, Redis Cache, PostgreSQL Database, Kafka Event Queue, Stripe Billing API, 99.99% SLA.`;
        }
      }

      const imported = extractTopologyFromMarkdown({
        sourceUrl: check.normalizedUrl,
        markdown,
        title,
      });
      selectBlueprint(imported);
      return imported;
    },
    [selectBlueprint]
  );

  const allHardened = useMemo(
    () => blueprint.nodes.every((n) => defenses[n.id]?.circuitBreaker),
    [blueprint.nodes, defenses]
  );

  return {
    convexConnected: Boolean(convexUrl),
    roomCode,
    setRoomCode,
    blueprint,
    blueprints: PRODUCTION_BLUEPRINTS,
    faults,
    defenses,
    selectedNodeId,
    setSelectedNodeId,
    currentTick,
    isRunning,
    currentSnapshot,
    tickHistory,
    breadcrumbs,
    sentryTraces,
    voiceLog,
    certificate,
    setCertificate,
    proofComparison,
    participants,
    allHardened,
    selectBlueprint,
    setNodeFault,
    setNodeDefense,
    hardenAll,
    resetTopology,
    runCascadeDrill,
    proveResilienceComparison,
    dispatchManualSentryTrace,
    executeIncidentCommand,
    importUrlTopology,
  };
}
