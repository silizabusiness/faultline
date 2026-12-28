import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type {
  NodeDefenseConfig,
  NodeFaultConfig,
  TickSnapshot,
  TopologyBlueprint,
} from "../shared/types";

interface TopologyCanvas3DProps {
  blueprint: TopologyBlueprint;
  snapshot: TickSnapshot;
  faults: Record<string, NodeFaultConfig>;
  defenses: Record<string, NodeDefenseConfig>;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}

interface ProjectedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

const COLOR_HEALTHY = new THREE.Color("#22D3EE");
const COLOR_DEGRADED = new THREE.Color("#F59E0B");
const COLOR_CRITICAL = new THREE.Color("#F43F5E");
const COLOR_ISOLATED = new THREE.Color("#10B981");

function statusColor(status: string): THREE.Color {
  if (status === "critical") return COLOR_CRITICAL;
  if (status === "degraded") return COLOR_DEGRADED;
  if (status === "isolated") return COLOR_ISOLATED;
  return COLOR_HEALTHY;
}

export const TopologyCanvas3D: React.FC<TopologyCanvas3DProps> = ({
  blueprint,
  snapshot,
  faults,
  defenses,
  selectedNodeId,
  onSelectNode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [labels, setLabels] = useState<Record<string, ProjectedLabel>>({});

  // Keep latest reactive props in refs for the 60fps Three.js loop without rebuilding WebGL context
  const snapshotRef = useRef(snapshot);
  const faultsRef = useRef(faults);
  const defensesRef = useRef(defenses);
  const selectedRef = useRef(selectedNodeId);
  const onSelectRef = useRef(onSelectNode);

  snapshotRef.current = snapshot;
  faultsRef.current = faults;
  defensesRef.current = defenses;
  selectedRef.current = selectedNodeId;
  onSelectRef.current = onSelectNode;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : "WebGL unavailable");
      return;
    }

    setWebglError(null);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 1000, container.clientHeight || 650);
    renderer.setClearColor(0x06080d, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06080d, 0.032);

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1000) / Math.max(1, container.clientHeight || 650),
      0.1,
      120
    );

    // Studio orbit camera state
    const orbit = {
      theta: 0.18,
      phi: 0.88,
      radius: 15.8,
      targetTheta: 0.18,
      targetPhi: 0.88,
      targetRadius: 15.8,
      target: new THREE.Vector3(0, 0.35, 0),
    };

    const updateCameraPos = () => {
      const sinPhi = Math.sin(orbit.phi);
      camera.position.set(
        orbit.target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
        orbit.target.y + orbit.radius * Math.cos(orbit.phi),
        orbit.target.z + orbit.radius * sinPhi * Math.cos(orbit.theta)
      );
      camera.lookAt(orbit.target);
    };
    updateCameraPos();

    // Studio Lighting (Obsidian + Brushed Titanium Rim Highlights)
    scene.add(new THREE.AmbientLight(0x94a3b8, 0.55));
    const keyLight = new THREE.DirectionalLight(0xe2e8f0, 1.85);
    keyLight.position.set(8, 15, 10);
    scene.add(keyLight);

    const cyanRim = new THREE.PointLight(0x22d3ee, 2.2, 28);
    cyanRim.position.set(-9, 6, -6);
    scene.add(cyanRim);

    const amberRim = new THREE.PointLight(0xf59e0b, 1.15, 24);
    amberRim.position.set(9, 5, 7);
    scene.add(amberRim);

    // Architectural Titanium Floor Grid
    const grid = new THREE.GridHelper(32, 32, 0x1e293b, 0x0f172a);
    grid.position.y = -0.02;
    scene.add(grid);

    const floorGeo = new THREE.CircleGeometry(18, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x070a11,
      roughness: 0.85,
      metalness: 0.35,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.04;
    scene.add(floor);

    // Build 3D Service Monoliths
    interface NodeVisual {
      id: string;
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      coreMesh: THREE.Mesh;
      coreMat: THREE.MeshStandardMaterial;
      rimMesh: THREE.Mesh;
      rimMat: THREE.MeshBasicMaterial;
      breakerRing: THREE.Mesh;
      shockwaveRing: THREE.Mesh;
      selectHalo: THREE.Mesh;
      worldPos: THREE.Vector3;
    }

    const nodeVisuals = new Map<string, NodeVisual>();
    const pickables: THREE.Object3D[] = [];

    const shellMatBase = new THREE.MeshStandardMaterial({
      color: 0x131926,
      metalness: 0.78,
      roughness: 0.28,
      transparent: true,
      opacity: 0.88,
    });
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x0c101a,
      metalness: 0.85,
      roughness: 0.22,
    });

    for (const node of blueprint.nodes) {
      const group = new THREE.Group();
      const [x, y, z] = node.position;
      group.position.set(x, 0, z);

      // Machined hexagonal titanium plinth
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.96, 0.22, 6), plinthMat);
      plinth.position.y = 0.11;
      group.add(plinth);

      // Outer smoked-titanium monolith chassis
      const height = 1.45 + y * 0.65;
      const shellGeo =
        node.tier === "data"
          ? new THREE.CylinderGeometry(0.62, 0.66, height, 6)
          : new THREE.BoxGeometry(1.18, height, 1.18);
      const hitMesh = new THREE.Mesh(shellGeo, shellMatBase.clone());
      hitMesh.position.y = 0.22 + height / 2;
      hitMesh.userData = { nodeId: node.id };
      group.add(hitMesh);
      pickables.push(hitMesh);

      // Internal luminous liquid-light queue saturation column
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x22d3ee,
        emissiveIntensity: 1.4,
        roughness: 0.2,
        metalness: 0.1,
      });
      const coreGeo = new THREE.CylinderGeometry(0.34, 0.34, height * 0.84, 6);
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.y = 0.24 + (height * 0.84) / 2;
      group.add(coreMesh);

      // Top emissive status crown rim
      const rimMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
      const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.032, 8, 6), rimMat);
      rimMesh.rotation.x = Math.PI / 2;
      rimMesh.position.y = 0.24 + height;
      group.add(rimMesh);

      // Emerald Circuit-Breaker Containment Shield Ring
      const breakerRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.16, 0.045, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 })
      );
      breakerRing.rotation.x = Math.PI / 2;
      breakerRing.position.y = 0.95;
      breakerRing.visible = false;
      group.add(breakerRing);

      // Expanding Tectonic Shockwave Ring (visible on faulted nodes)
      const shockwaveRing = new THREE.Mesh(
        new THREE.RingGeometry(0.95, 1.12, 32),
        new THREE.MeshBasicMaterial({
          color: 0xf43f5e,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.0,
        })
      );
      shockwaveRing.rotation.x = -Math.PI / 2;
      shockwaveRing.position.y = 0.04;
      group.add(shockwaveRing);

      // Floor Selection Halo
      const selectHalo = new THREE.Mesh(
        new THREE.RingGeometry(1.02, 1.16, 6),
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
      );
      selectHalo.rotation.x = -Math.PI / 2;
      selectHalo.position.y = 0.03;
      selectHalo.visible = node.id === selectedRef.current;
      group.add(selectHalo);

      scene.add(group);
      nodeVisuals.set(node.id, {
        id: node.id,
        group,
        hitMesh,
        coreMesh,
        coreMat,
        rimMesh,
        rimMat,
        breakerRing,
        shockwaveRing,
        selectHalo,
        worldPos: new THREE.Vector3(x, height + 0.72, z),
      });
    }

    // Build 3D Data Conduits & Animated Traffic Packets
    interface EdgeVisual {
      id: string;
      curve: THREE.CatmullRomCurve3;
      tubeMat: THREE.MeshBasicMaterial;
      packets: { mesh: THREE.Mesh; offset: number; reverse: boolean }[];
    }

    const edgeVisuals: EdgeVisual[] = [];
    const packetGeo = new THREE.SphereGeometry(0.085, 8, 8);

    for (const edge of blueprint.edges) {
      const fromNode = blueprint.nodes.find((n) => n.id === edge.from);
      const toNode = blueprint.nodes.find((n) => n.id === edge.to);
      if (!fromNode || !toNode) continue;

      const start = new THREE.Vector3(fromNode.position[0], 0.65, fromNode.position[2]);
      const end = new THREE.Vector3(toNode.position[0], 0.65, toNode.position[2]);
      const mid = start.clone().lerp(end, 0.5);
      mid.y += edge.sync ? 0.55 : 1.15;

      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, edge.sync ? 0.034 : 0.022, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: edge.sync ? 0.42 : 0.25,
      });
      scene.add(new THREE.Mesh(tubeGeo, tubeMat));

      const packets: EdgeVisual["packets"] = [];
      for (let i = 0; i < 4; i++) {
        const pMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
        const mesh = new THREE.Mesh(packetGeo, pMat);
        scene.add(mesh);
        packets.push({ mesh, offset: i * 0.25, reverse: i === 3 });
      }

      edgeVisuals.push({ id: edge.id, curve, tubeMat, packets });
    }

    // Pointer Orbit + Accurate Raycast Picking
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let isDragging = false;
    let dragDist = 0;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      dragDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (isDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        dragDist += Math.hypot(dx, dy);
        lastX = e.clientX;
        lastY = e.clientY;
        orbit.targetTheta -= dx * 0.0065;
        orbit.targetPhi = Math.max(0.32, Math.min(1.38, orbit.targetPhi - dy * 0.0065));
      } else {
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        renderer.domElement.style.cursor = hits.length > 0 ? "pointer" : "grab";
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isDragging && dragDist < 6) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        if (hits.length > 0) {
          const hitNodeId = hits[0].object.userData.nodeId as string | undefined;
          if (hitNodeId) onSelectRef.current(hitNodeId);
        }
      }
      isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbit.targetRadius = Math.max(9.5, Math.min(25, orbit.targetRadius + e.deltaY * 0.01));
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 1000;
      const h = Math.max(1, container.clientHeight || 650);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // 60fps Studio Animation Loop
    let rafId = 0;
    const clock = new THREE.Clock();
    let lastLabelSync = 0;
    const tempVec = new THREE.Vector3();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      // Smooth damped orbit
      orbit.theta += (orbit.targetTheta - orbit.theta) * 0.1;
      orbit.phi += (orbit.targetPhi - orbit.phi) * 0.1;
      orbit.radius += (orbit.targetRadius - orbit.radius) * 0.1;
      updateCameraPos();

      const snap = snapshotRef.current;
      const activeFaults = faultsRef.current;
      const selected = selectedRef.current;

      // Update monolith visuals from live telemetry
      for (const [id, vis] of nodeVisuals.entries()) {
        const tel = snap.nodes[id];
        const fault = activeFaults[id];
        const col = statusColor(tel?.status ?? "healthy");

        vis.coreMat.color.lerp(col, 0.15);
        vis.coreMat.emissive.lerp(col, 0.15);
        vis.rimMat.color.lerp(col, 0.18);

        const util = Math.max(0.18, Math.min(1.45, tel?.queueUtilization ?? 0.4));
        const targetScaleY = Math.min(1.18, 0.25 + util * 0.65);
        vis.coreMesh.scale.y += (targetScaleY - vis.coreMesh.scale.y) * 0.12;

        // Selection halo
        vis.selectHalo.visible = id === selected;
        if (vis.selectHalo.visible) {
          vis.selectHalo.rotation.z = elapsed * 0.6;
        }

        // Emerald Circuit Breaker Shield
        const isOpen = tel?.breakerState === "OPEN";
        vis.breakerRing.visible = isOpen;
        if (isOpen) {
          vis.breakerRing.rotation.z = -elapsed * 1.4;
          vis.breakerRing.position.y = 0.95 + Math.sin(elapsed * 3) * 0.08;
        }

        // Shockwave on directly faulted or critical nodes
        const isFaulted = (fault && fault.kind !== "none") || tel?.status === "critical";
        const swMat = vis.shockwaveRing.material as THREE.MeshBasicMaterial;
        if (isFaulted) {
          const wave = (elapsed * 0.85) % 1;
          const s = 1 + wave * 2.2;
          vis.shockwaveRing.scale.set(s, s, 1);
          swMat.opacity = (1 - wave) * 0.65;
          swMat.color.copy(tel?.status === "critical" ? COLOR_CRITICAL : COLOR_DEGRADED);
        } else {
          swMat.opacity = 0;
        }
      }

      // Update 3D conduits & traffic packets
      for (const ev of edgeVisuals) {
        const et = snap.edges[ev.id];
        const state = et?.state ?? "healthy";
        const col =
          state === "storm"
            ? COLOR_CRITICAL
            : state === "pressured"
              ? COLOR_DEGRADED
              : state === "isolated"
                ? COLOR_ISOLATED
                : COLOR_HEALTHY;

        ev.tubeMat.color.lerp(col, 0.15);
        ev.tubeMat.opacity = state === "isolated" ? 0.16 : state === "storm" ? 0.78 : 0.42;

        const speed = state === "storm" ? 0.92 : state === "pressured" ? 0.48 : state === "isolated" ? 0.08 : 0.32;
        for (const p of ev.packets) {
          const pMat = p.mesh.material as THREE.MeshBasicMaterial;
          pMat.color.copy(col);
          // Reverse packets only appear during retry storms (visualizing upstream retry amplification!)
          if (p.reverse && state !== "storm") {
            p.mesh.visible = false;
            continue;
          }
          p.mesh.visible = state !== "isolated" || p.offset < 0.3;
          const rawT = (elapsed * speed + p.offset) % 1;
          const t = p.reverse ? 1 - rawT : rawT;
          ev.curve.getPointAt(t, p.mesh.position);
          const scale = state === "storm" ? 1.35 : 0.95;
          p.mesh.scale.setScalar(scale);
        }
      }

      renderer.render(scene, camera);

      // Project crisp HTML labels at ~24fps to keep React overhead near zero
      if (elapsed - lastLabelSync > 0.042) {
        lastLabelSync = elapsed;
        const w = container.clientWidth || 1000;
        const h = container.clientHeight || 650;
        const nextLabels: Record<string, ProjectedLabel> = {};
        for (const [id, vis] of nodeVisuals.entries()) {
          tempVec.copy(vis.worldPos).project(camera);
          nextLabels[id] = {
            id,
            x: (tempVec.x * 0.5 + 0.5) * w,
            y: (-tempVec.y * 0.5 + 0.5) * h,
            visible: tempVec.z < 1,
          };
        }
        setLabels(nextLabels);
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      renderer.dispose();
    };
  }, [blueprint]);

  if (webglError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#06080D] p-8">
        <div className="studio-glass rounded-2xl p-6 max-w-md text-center">
          <p className="text-cyan-400 font-mono-tech text-xs uppercase tracking-widest mb-2">
            3D Viewport Notice
          </p>
          <p className="text-slate-200 text-sm">{webglError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full" />

      {/* Projected Crisp Studio Telemetry Tags */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {blueprint.nodes.map((node) => {
          const pos = labels[node.id];
          if (!pos || !pos.visible) return null;
          const tel = snapshot.nodes[node.id];
          const fault = faults[node.id];
          const def = defenses[node.id];
          const isSelected = node.id === selectedNodeId;
          const status = tel?.status ?? "healthy";

          const accentBorder =
            status === "critical"
              ? "border-rose-500/70 shadow-rose-500/20"
              : status === "degraded"
                ? "border-amber-400/70 shadow-amber-500/20"
                : status === "isolated"
                  ? "border-emerald-400/80 shadow-emerald-500/25"
                  : isSelected
                    ? "border-cyan-400/80 shadow-cyan-500/25"
                    : "border-white/15";

          const dotColor =
            status === "critical"
              ? "bg-rose-500"
              : status === "degraded"
                ? "bg-amber-400"
                : status === "isolated"
                  ? "bg-emerald-400"
                  : "bg-cyan-400";

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectNode(node.id)}
              style={{
                transform: `translate(-50%, -100%) translate3d(${pos.x}px, ${pos.y}px, 0)`,
              }}
              className={`pointer-events-auto absolute top-0 left-0 px-2.5 py-1.5 rounded-lg bg-[#090D16]/85 backdrop-blur-md border transition-colors shadow-lg text-left ${accentBorder}`}
            >
              <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                <span className="font-mono-tech text-[10px] font-semibold tracking-wider text-slate-100 whitespace-nowrap">
                  {node.shortCode}
                </span>
                {fault && fault.kind !== "none" && (
                  <span className="px-1 py-0.2 rounded bg-rose-500/25 text-rose-300 font-mono-tech text-[9px] uppercase">
                    {fault.kind}
                  </span>
                )}
                {def?.circuitBreaker && (
                  <span className="px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-mono-tech text-[9px] uppercase">
                    CB
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5 font-mono-tech text-[10px] text-slate-400 whitespace-nowrap">
                <span>{Math.round(tel?.p95LatencyMs ?? node.baseLatencyMs)}ms</span>
                <span className="text-slate-600">·</span>
                <span
                  className={
                    (tel?.availabilityPct ?? 99.99) < 95
                      ? "text-rose-400 font-semibold"
                      : "text-cyan-300"
                  }
                >
                  {(tel?.availabilityPct ?? node.claimedSla).toFixed(1)}%
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Subtle Bottom-Left Camera Legend */}
      <div className="pointer-events-none absolute bottom-3 left-4 flex items-center gap-3 text-[11px] font-mono-tech text-slate-500">
        <span>DRAG TO ORBIT</span>
        <span>·</span>
        <span>SCROLL TO ZOOM</span>
        <span>·</span>
        <span>CLICK MONOLITH TO INJECT FAULT</span>
      </div>
    </div>
  );
};
