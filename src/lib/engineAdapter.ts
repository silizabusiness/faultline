import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { convexClient } from "../main";
import { PRODUCTION_BLUEPRINTS, getBlueprintById } from "../shared/blueprints";
import {
  DEFAULT_DEFENSE,
  DEFAULT_FAULT,
  DRILL_TOTAL_TICKS,
  HARDENED_DEFENSE,
  buildResilienceCertificate,
  computeCascadeTick,
  computeErrorBudgetImpact,
  generateIncidentReport,
  runDeterministicDrill,
} from "../shared/physics";
import { SRE_SCENARIOS, buildScenarioFaultMap } from "../shared/scenarios";
import { parseIncidentCommand } from "../shared/commandParser";
import { extractTopologyFromMarkdown, validatePublicScrapeUrl } from "../shared/urlParser";
import type {
  DrillBreadcrumb,
  DrillHistoryEntry,
  IncidentReportData,
  NodeDefenseConfig,
  NodeFaultConfig,
  ParsedVoiceCommand,
  ResilienceCertificate,
  ServiceEdge,
  ServiceNode,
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

export interface GlobalConvexMetrics {
  totalDrills: number;
  totalCertificates: number;
  totalDowntimeSavedSec: number;
  liveSynced: boolean;
}

const HISTORY_STORAGE_KEY = "faultline_drill_history_v2";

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

function loadStoredHistory(): DrillHistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 25) : [];
  } catch {
    return [];
  }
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
  const [activeScenarioId, setActiveScenarioId] = useState<string>(SRE_SCENARIOS[0].id);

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
  const [latestReport, setLatestReport] = useState<IncidentReportData | null>(() => {
    const bp = PRODUCTION_BLUEPRINTS[0];
    const scenario = SRE_SCENARIOS[0];
    const { faults: scenFaults } = buildScenarioFaultMap(bp, scenario);
    const defs = makeInitialMaps(bp).defenses;
    const drill = runDeterministicDrill({
      blueprint: bp,
      faults: scenFaults,
      defenses: defs,
      mode: "unguarded",
    });
    return generateIncidentReport({
      blueprint: bp,
      drill,
      faults: scenFaults,
      defenses: defs,
      scenarioName: scenario.name,
    });
  });
  const [history, setHistory] = useState<DrillHistoryEntry[]>(loadStoredHistory);
  const [globalMetrics, setGlobalMetrics] = useState<GlobalConvexMetrics>({
    totalDrills: 0,
    totalCertificates: 0,
    totalDowntimeSavedSec: 0,
    liveSynced: false,
  });
  const [participants, setParticipants] = useState<ParticipantInfo[]>([
    { sessionId: "local-self", displayName: "You (Incident Commander)" },
  ]);

  const timerRef = useRef<number | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const roomSyncedRef = useRef<boolean>(false);

  const currentSnapshot = useMemo(
    () => tickHistory[tickHistory.length - 1],
    [tickHistory]
  );

  const errorBudget = useMemo(
    () => computeErrorBudgetImpact(blueprint.claimedSla, currentSnapshot.systemAvailabilityPct),
    [blueprint.claimedSla, currentSnapshot.systemAvailabilityPct]
  );

  // Persist history cache locally
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 25)));
    } catch {
      // ignore quota errors
    }
  }, [history]);

  // Connect to live Convex room & fetch real aggregate metrics
  useEffect(() => {
    const client = convexClient;
    if (!client) return;
    let cancelled = false;

    const bootstrapConvex = async () => {
      try {
        await client.mutation(api.rooms.createOrJoinRoom, {
          code: roomCode,
          blueprintId: blueprint.id,
        });
        roomSyncedRef.current = true;
        const m = await client.query(api.cascade.getGlobalMetrics, {});
        if (!cancelled && m) {
          setGlobalMetrics({
            totalDrills: m.totalCertificates ?? 0,
            totalCertificates: m.totalCertificates ?? 0,
            totalDowntimeSavedSec: m.totalDowntimeSavedSec ?? 0,
            liveSynced: true,
          });
        }
      } catch {
        // graceful offline fallback
      }
    };

    bootstrapConvex();
    return () => {
      cancelled = true;
    };
  }, [roomCode]);

  // Sync URL ?room=XXXX and open BroadcastChannel for real multi-tab GameDay sync
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("room") !== roomCode) {
      url.searchParams.set("room", roomCode);
      window.history.replaceState({}, "", url.toString());
    }

    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(`faultline-room-${roomCode}`);
      channelRef.current = ch;
      const myId = `tab-${Math.random().toString(36).slice(2, 7)}`;

      ch.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "ping") {
          setParticipants((prev) => {
            if (prev.some((p) => p.sessionId === msg.sessionId)) return prev;
            return [...prev, { sessionId: msg.sessionId, displayName: msg.displayName }];
          });
          ch.postMessage({ type: "pong", sessionId: myId, displayName: `Peer-${myId.slice(-3).toUpperCase()}` });
        } else if (msg.type === "pong") {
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

  const syncBlueprintToConvex = useCallback(
    async (bp: TopologyBlueprint) => {
      if (!convexClient || !roomSyncedRef.current) return;
      try {
        await convexClient.mutation(api.rooms.setRoomBlueprint, {
          roomCode,
          blueprintJson: JSON.stringify(bp),
        });
      } catch {
        // non-blocking
      }
    },
    [roomCode]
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
      setSelectedNodeId(bp.recommendedFaultNodeId || bp.nodes[0]?.id || "");
      setBreadcrumbs([]);
      setCertificate(null);
      setProofComparison(null);
      recomputePreview(bp, maps.faults, maps.defenses, 0);
      void syncBlueprintToConvex(bp);
      channelRef.current?.postMessage({
        type: "sync_state",
        blueprint: bp,
        faults: maps.faults,
        defenses: maps.defenses,
      });
    },
    [recomputePreview, stopTimer, syncBlueprintToConvex]
  );

  // --- Topology Editing (Service Map) ---
  const addServiceNode = useCallback(
    (input: {
      name: string;
      shortCode: string;
      tier: ServiceNode["tier"];
      baseLatencyMs: number;
      baseRps: number;
      maxCapacityRps: number;
      timeoutMs: number;
      maxRetries: number;
      description: string;
      connectFromNodeId?: string;
      edgeProtocol?: ServiceEdge["protocol"];
      edgeSync?: boolean;
    }) => {
      stopTimer();
      const id = `svc-${input.shortCode.toLowerCase().replace(/[^a-z0-9]/g, "")}-${Date.now().toString(36).slice(-3)}`;
      const newNode: ServiceNode = {
        id,
        name: input.name.trim() || "New Service",
        shortCode: (input.shortCode.trim() || "SVC").toUpperCase().slice(0, 6),
        tier: input.tier,
        position: [0, 0, 0],
        baseLatencyMs: Math.max(2, input.baseLatencyMs),
        baseRps: Math.max(50, input.baseRps),
        maxCapacityRps: Math.max(100, input.maxCapacityRps),
        timeoutMs: Math.max(100, input.timeoutMs),
        maxRetries: Math.max(0, Math.min(8, input.maxRetries)),
        claimedSla: blueprint.claimedSla,
        isCriticalPath: input.tier === "edge" || input.tier === "compute",
        description: input.description.trim() || "Custom service added in FAULTLINE Service Map.",
      };

      const nextEdges = [...blueprint.edges];
      if (input.connectFromNodeId && blueprint.nodes.some((n) => n.id === input.connectFromNodeId)) {
        nextEdges.push({
          id: `edge-${input.connectFromNodeId}-${id}`,
          from: input.connectFromNodeId,
          to: id,
          protocol: input.edgeProtocol ?? "gRPC",
          sync: input.edgeSync ?? true,
          weight: 0.7,
          fallbackAvailable: false,
        });
      }

      const nextBp: TopologyBlueprint = {
        ...blueprint,
        nodes: [...blueprint.nodes, newNode],
        edges: nextEdges,
      };
      const nextFaults = { ...faults, [id]: { ...DEFAULT_FAULT } };
      const nextDefenses = { ...defenses, [id]: { ...DEFAULT_DEFENSE } };
      setBlueprint(nextBp);
      setFaults(nextFaults);
      setDefenses(nextDefenses);
      setSelectedNodeId(id);
      recomputePreview(nextBp, nextFaults, nextDefenses, 0);
      void syncBlueprintToConvex(nextBp);
    },
    [blueprint, defenses, faults, recomputePreview, stopTimer, syncBlueprintToConvex]
  );

  const updateServiceNode = useCallback(
    (nodeId: string, patch: Partial<ServiceNode>) => {
      stopTimer();
      const nextBp: TopologyBlueprint = {
        ...blueprint,
        nodes: blueprint.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
      };
      setBlueprint(nextBp);
      const hasAnyFault = Object.values(faults).some((f) => f.kind !== "none");
      recomputePreview(nextBp, faults, defenses, hasAnyFault ? Math.max(currentTick, 4) : 0);
      void syncBlueprintToConvex(nextBp);
    },
    [blueprint, currentTick, defenses, faults, recomputePreview, stopTimer, syncBlueprintToConvex]
  );

  const removeServiceNode = useCallback(
    (nodeId: string) => {
      if (blueprint.nodes.length <= 2) return; // keep at least 2 nodes for a meaningful graph
      stopTimer();
      const nextNodes = blueprint.nodes.filter((n) => n.id !== nodeId);
      const nextEdges = blueprint.edges.filter((e) => e.from !== nodeId && e.to !== nodeId);
      const nextBp: TopologyBlueprint = {
        ...blueprint,
        recommendedFaultNodeId:
          blueprint.recommendedFaultNodeId === nodeId
            ? nextNodes[nextNodes.length - 1].id
            : blueprint.recommendedFaultNodeId,
        nodes: nextNodes,
        edges: nextEdges,
      };
      const nextFaults = { ...faults };
      const nextDefenses = { ...defenses };
      delete nextFaults[nodeId];
      delete nextDefenses[nodeId];
      setBlueprint(nextBp);
      setFaults(nextFaults);
      setDefenses(nextDefenses);
      if (selectedNodeId === nodeId) {
        setSelectedNodeId(nextNodes[0].id);
      }
      recomputePreview(nextBp, nextFaults, nextDefenses, 0);
      void syncBlueprintToConvex(nextBp);
    },
    [blueprint, defenses, faults, recomputePreview, selectedNodeId, stopTimer, syncBlueprintToConvex]
  );

  const addServiceEdge = useCallback(
    (input: {
      from: string;
      to: string;
      protocol: ServiceEdge["protocol"];
      sync: boolean;
      weight: number;
      fallbackAvailable: boolean;
    }) => {
      if (input.from === input.to) return;
      if (blueprint.edges.some((e) => e.from === input.from && e.to === input.to)) return;
      stopTimer();
      const newEdge: ServiceEdge = {
        id: `edge-${input.from}-${input.to}-${Date.now().toString(36).slice(-3)}`,
        ...input,
      };
      const nextBp: TopologyBlueprint = {
        ...blueprint,
        edges: [...blueprint.edges, newEdge],
      };
      setBlueprint(nextBp);
      recomputePreview(nextBp, faults, defenses, 0);
      void syncBlueprintToConvex(nextBp);
    },
    [blueprint, defenses, faults, recomputePreview, stopTimer, syncBlueprintToConvex]
  );

  const removeServiceEdge = useCallback(
    (edgeId: string) => {
      stopTimer();
      const nextBp: TopologyBlueprint = {
        ...blueprint,
        edges: blueprint.edges.filter((e) => e.id !== edgeId),
      };
      setBlueprint(nextBp);
      recomputePreview(nextBp, faults, defenses, 0);
      void syncBlueprintToConvex(nextBp);
    },
    [blueprint, defenses, faults, recomputePreview, stopTimer, syncBlueprintToConvex]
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

  const recordCompletedRun = useCallback(
    async (params: {
      bp: TopologyBlueprint;
      activeFaults: Record<string, NodeFaultConfig>;
      activeDefenses: Record<string, NodeDefenseConfig>;
      fullResult: ReturnType<typeof runDeterministicDrill>;
      scenarioId: string;
      scenarioName: string;
      mode: "unguarded" | "hardened" | "custom";
    }) => {
      const { bp, activeFaults, activeDefenses, fullResult, scenarioId, scenarioName, mode } = params;

      const receipt = captureFaultlineDrillTrace({
        drillId: fullResult.drillId,
        topologyName: bp.name,
        originNode: fullResult.originNodeId,
        cascadeDepth: fullResult.maxCascadeDepth,
        finalAvailabilityPct: fullResult.finalAvailabilityPct,
        peakRetryAmplification: fullResult.peakRetryAmplification,
      });
      setSentryTraces((prev) => [receipt, ...prev].slice(0, 12));

      const report = generateIncidentReport({
        blueprint: bp,
        drill: fullResult,
        faults: activeFaults,
        defenses: activeDefenses,
        scenarioName,
        sentryTraceId: receipt.eventId,
      });
      setLatestReport(report);

      let persistedToConvex = false;
      if (convexClient && roomSyncedRef.current) {
        try {
          await convexClient.mutation(api.cascade.startDrill, {
            roomCode,
            mode,
            scheduleRealtime: false,
          });
          persistedToConvex = true;
          const m = await convexClient.query(api.cascade.getGlobalMetrics, {});
          if (m) {
            setGlobalMetrics((prev) => ({
              totalDrills: Math.max(prev.totalDrills + 1, m.totalCertificates ?? 0),
              totalCertificates: m.totalCertificates ?? 0,
              totalDowntimeSavedSec: m.totalDowntimeSavedSec ?? 0,
              liveSynced: true,
            }));
          }
        } catch {
          // rate-limited or offline; keep local run intact
        }
      }

      const peakP95Ms = Math.max(...fullResult.ticks.map((t) => t.criticalPathLatencyMs));
      const peakP99Ms = Math.max(...fullResult.ticks.map((t) => t.criticalPathP99Ms));
      const originNode = bp.nodes.find((n) => n.id === fullResult.originNodeId) ?? bp.nodes[0];

      const entry: DrillHistoryEntry = {
        id: `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        createdAt: Date.now(),
        topologyId: bp.id,
        topologyName: bp.name,
        scenarioId,
        scenarioName,
        mode,
        originNodeId: originNode.id,
        originNodeName: originNode.name,
        claimedSlaPct: bp.claimedSla,
        minAvailabilityPct: fullResult.minAvailabilityPct,
        finalAvailabilityPct: fullResult.finalAvailabilityPct,
        peakP95Ms,
        peakP99Ms,
        peakRetryAmplification: fullResult.peakRetryAmplification,
        blastRadiusCount: fullResult.blastRadiusCount,
        totalNodes: bp.nodes.length,
        persistedToConvex,
        sentryTraceId: receipt.eventId,
        report,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 25));
      return { report, entry };
    },
    [roomCode]
  );

  const runCascadeDrill = useCallback(
    (
      modeOverride?: "unguarded" | "hardened",
      overrides?: {
        faults?: Record<string, NodeFaultConfig>;
        defenses?: Record<string, NodeDefenseConfig>;
        scenarioId?: string;
        scenarioName?: string;
        focusNodeId?: string;
      }
    ) => {
      stopTimer();

      let activeFaults = overrides?.faults ? { ...overrides.faults } : { ...faults };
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
        setSelectedNodeId(overrides?.focusNodeId ?? blueprint.recommendedFaultNodeId);
      } else if (overrides?.faults) {
        setFaults(activeFaults);
        if (overrides.focusNodeId) setSelectedNodeId(overrides.focusNodeId);
      }

      let activeDefenses = overrides?.defenses ? { ...overrides.defenses } : { ...defenses };
      if (modeOverride === "unguarded") {
        activeDefenses = {};
        for (const n of blueprint.nodes) activeDefenses[n.id] = { ...DEFAULT_DEFENSE };
        setDefenses(activeDefenses);
      } else if (modeOverride === "hardened") {
        activeDefenses = {};
        for (const n of blueprint.nodes) activeDefenses[n.id] = { ...HARDENED_DEFENSE };
        setDefenses(activeDefenses);
      } else if (overrides?.defenses) {
        setDefenses(activeDefenses);
      }

      const activeScen = SRE_SCENARIOS.find((s) => s.id === (overrides?.scenarioId ?? activeScenarioId));
      const scenarioId = overrides?.scenarioId ?? activeScen?.id ?? "custom";
      const scenarioName = overrides?.scenarioName ?? activeScen?.name ?? "Custom Fault Injection";
      const mode: "unguarded" | "hardened" | "custom" = modeOverride ?? "custom";

      const fullResult = runDeterministicDrill({
        blueprint,
        faults: activeFaults,
        defenses: activeDefenses,
        mode,
      });

      setIsRunning(true);
      setTickHistory([fullResult.ticks[0]]);
      setCurrentTick(0);
      setBreadcrumbs([]);

      let step = 1;
      timerRef.current = window.setInterval(() => {
        if (step > DRILL_TOTAL_TICKS) {
          stopTimer();
          void recordCompletedRun({
            bp: blueprint,
            activeFaults,
            activeDefenses,
            fullResult,
            scenarioId,
            scenarioName,
            mode,
          });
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
      }, 280);
    },
    [activeScenarioId, blueprint, defenses, faults, recordCompletedRun, stopTimer]
  );

  const runScenario = useCallback(
    (scenarioId: string, modeOverride?: "unguarded" | "hardened") => {
      const scenario = SRE_SCENARIOS.find((s) => s.id === scenarioId) ?? SRE_SCENARIOS[0];
      setActiveScenarioId(scenario.id);
      const { targetNode, faults: scenFaults } = buildScenarioFaultMap(blueprint, scenario);
      runCascadeDrill(modeOverride, {
        faults: scenFaults,
        scenarioId: scenario.id,
        scenarioName: scenario.name,
        focusNodeId: targetNode.id,
      });
    },
    [blueprint, runCascadeDrill]
  );

  const applyFixAndRerun = useCallback(
    (defensePatch: Record<string, NodeDefenseConfig>, fixLabel?: string) => {
      runCascadeDrill(undefined, {
        defenses: defensePatch,
        scenarioName: fixLabel ? `Re-run after: ${fixLabel}` : "Fix & Re-run Verification",
      });
    },
    [runCascadeDrill]
  );

  const proveResilienceComparison = useCallback(
    (scenarioOverrideId?: string) => {
      stopTimer();
      let activeFaults = faults;
      let scenarioName = SRE_SCENARIOS.find((s) => s.id === activeScenarioId)?.name ?? "Custom Fault";
      let scenarioId = activeScenarioId;

      if (scenarioOverrideId) {
        const scen = SRE_SCENARIOS.find((s) => s.id === scenarioOverrideId);
        if (scen) {
          const built = buildScenarioFaultMap(blueprint, scen);
          activeFaults = built.faults;
          setFaults(activeFaults);
          setSelectedNodeId(built.targetNode.id);
          setActiveScenarioId(scen.id);
          scenarioName = scen.name;
          scenarioId = scen.id;
        }
      }

      const { unguarded, hardened, certificate: cert } = buildResilienceCertificate({
        blueprint,
        faults: activeFaults,
      });
      setCertificate(cert);
      setProofComparison({
        unguardedTicks: unguarded.ticks,
        hardenedTicks: hardened.ticks,
      });

      const unguardedDefs: Record<string, NodeDefenseConfig> = {};
      for (const n of blueprint.nodes) unguardedDefs[n.id] = { ...DEFAULT_DEFENSE };

      const report = generateIncidentReport({
        blueprint,
        drill: unguarded,
        faults: activeFaults,
        defenses: unguardedDefs,
        scenarioName,
      });
      setLatestReport(report);

      // Persist certificate to Convex if connected
      const client = convexClient;
      if (client && roomSyncedRef.current) {
        void client
          .mutation(api.cascade.generateProofCertificate, { roomCode })
          .then(async () => {
            const m = await client.query(api.cascade.getGlobalMetrics, {});
            if (m) {
              setGlobalMetrics((prev) => ({
                totalDrills: Math.max(prev.totalDrills, m.totalCertificates ?? 0),
                totalCertificates: m.totalCertificates ?? 0,
                totalDowntimeSavedSec: m.totalDowntimeSavedSec ?? 0,
                liveSynced: true,
              }));
            }
          })
          .catch(() => {});
      }

      // Leave viewport showing the hardened proof state
      const hardenedMap: Record<string, NodeDefenseConfig> = {};
      for (const n of blueprint.nodes) hardenedMap[n.id] = { ...HARDENED_DEFENSE };
      setDefenses(hardenedMap);
      setTickHistory(hardened.ticks);
      setCurrentTick(DRILL_TOTAL_TICKS);

      // Record in history
      const peakP95Ms = Math.max(...unguarded.ticks.map((t) => t.criticalPathLatencyMs));
      const peakP99Ms = Math.max(...unguarded.ticks.map((t) => t.criticalPathP99Ms));
      const originNode = blueprint.nodes.find((n) => n.id === unguarded.originNodeId) ?? blueprint.nodes[0];
      const entry: DrillHistoryEntry = {
        id: `cmp-${Date.now().toString(36)}`,
        createdAt: Date.now(),
        topologyId: blueprint.id,
        topologyName: blueprint.name,
        scenarioId,
        scenarioName: `${scenarioName} (Before / After)`,
        mode: "unguarded",
        originNodeId: originNode.id,
        originNodeName: originNode.name,
        claimedSlaPct: blueprint.claimedSla,
        minAvailabilityPct: unguarded.minAvailabilityPct,
        finalAvailabilityPct: unguarded.finalAvailabilityPct,
        peakP95Ms,
        peakP99Ms,
        peakRetryAmplification: unguarded.peakRetryAmplification,
        blastRadiusCount: unguarded.blastRadiusCount,
        totalNodes: blueprint.nodes.length,
        persistedToConvex: Boolean(convexClient && roomSyncedRef.current),
        report,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 25));

      return { cert, report };
    },
    [activeScenarioId, blueprint, faults, roomCode, stopTimer]
  );

  const importUrlTopology = useCallback(
    async (rawUrl: string, fallbackMarkdown?: string): Promise<TopologyBlueprint> => {
      const check = validatePublicScrapeUrl(rawUrl);
      if (!check.valid || !check.normalizedUrl) {
        throw new Error(check.reason ?? "Invalid URL");
      }

      const hostname = new URL(check.normalizedUrl).hostname;
      const markdown =
        fallbackMarkdown?.trim() ||
        `# ${hostname} Production Architecture
Edge CDN routes traffic to API Gateway, Auth Service, Core Compute API, Redis Session Cache, PostgreSQL Primary Database, and Stripe Payment Gateway with Kafka Async Events.`;
      const bp = extractTopologyFromMarkdown({
        sourceUrl: check.normalizedUrl,
        title: `${hostname} Production Architecture`,
        markdown,
      });
      selectBlueprint(bp);
      return bp;
    },
    [selectBlueprint]
  );

  const executeIncidentCommand = useCallback(
    (transcript: string, provider: "assemblyai" | "command_bar" = "command_bar"): ParsedVoiceCommand => {
      const parsed = parseIncidentCommand(transcript, blueprint);
      setVoiceLog((prev) =>
        [
          {
            id: `cmd-${Date.now()}`,
            transcript,
            summary: parsed.summary,
            provider,
            at: Date.now(),
          },
          ...prev,
        ].slice(0, 8)
      );

      if (parsed.action === "sever" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeFault(parsed.targetNodeId, { kind: "sever", addedLatencyMs: 2500, errorRate: 0.98 });
      } else if (parsed.action === "latency" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeFault(parsed.targetNodeId, {
          kind: "latency",
          addedLatencyMs: parsed.latencyMs ?? 1500,
          errorRate: 0.28,
        });
      } else if (parsed.action === "saturation" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeFault(parsed.targetNodeId, { kind: "saturation", addedLatencyMs: 900, errorRate: 0.55 });
      } else if (parsed.action === "arm_breaker" && parsed.targetNodeId) {
        setSelectedNodeId(parsed.targetNodeId);
        setNodeDefense(parsed.targetNodeId, {
          ...(defenses[parsed.targetNodeId] ?? DEFAULT_DEFENSE),
          circuitBreaker: true,
        });
      } else if (parsed.action === "harden_all") {
        hardenAll(true);
      } else if (parsed.action === "run_drill") {
        runCascadeDrill();
      } else if (parsed.action === "reset") {
        resetTopology();
      }
      return parsed;
    },
    [blueprint, defenses, hardenAll, resetTopology, runCascadeDrill, setNodeDefense, setNodeFault]
  );

  const dispatchManualSentryTrace = useCallback(() => {
    const receipt = captureFaultlineDrillTrace({
      drillId: `manual-${Date.now().toString(36)}`,
      topologyName: blueprint.name,
      originNode: selectedNodeId,
      cascadeDepth: currentSnapshot.blastRadiusNodes.length,
      finalAvailabilityPct: currentSnapshot.systemAvailabilityPct,
      peakRetryAmplification: currentSnapshot.peakRetryAmplification,
    });
    setSentryTraces((prev) => [receipt, ...prev].slice(0, 12));
    return receipt;
  }, [blueprint.name, currentSnapshot, selectedNodeId]);

  const allHardened = useMemo(
    () =>
      blueprint.nodes.every((n) => {
        const d = defenses[n.id];
        return d?.circuitBreaker && d?.retryBudgetCap && d?.loadShedding;
      }),
    [blueprint.nodes, defenses]
  );

  return {
    convexConnected: Boolean(convexUrl),
    globalMetrics,
    roomCode,
    setRoomCode,
    blueprints: PRODUCTION_BLUEPRINTS,
    scenarios: SRE_SCENARIOS,
    activeScenarioId,
    blueprint,
    faults,
    defenses,
    selectedNodeId,
    setSelectedNodeId,
    currentTick,
    isRunning,
    tickHistory,
    currentSnapshot,
    errorBudget,
    breadcrumbs,
    sentryTraces,
    voiceLog,
    certificate,
    setCertificate,
    proofComparison,
    latestReport,
    setLatestReport,
    history,
    participants,
    allHardened,
    selectBlueprint,
    addServiceNode,
    updateServiceNode,
    removeServiceNode,
    addServiceEdge,
    removeServiceEdge,
    setNodeFault,
    setNodeDefense,
    hardenAll,
    resetTopology,
    runCascadeDrill,
    runScenario,
    applyFixAndRerun,
    proveResilienceComparison,
    importUrlTopology,
    executeIncidentCommand,
    dispatchManualSentryTrace,
  };
}
