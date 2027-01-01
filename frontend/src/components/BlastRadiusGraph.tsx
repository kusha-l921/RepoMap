"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Box,
  Crosshair,
  FileCode2,
  FunctionSquare,
  Info,
  Maximize2,
  Minus,
  Plus,
  Radar,
  RotateCcw,
  Search,
} from "lucide-react";
import { layoutGraphWithDagre, NODE_HEIGHT, NODE_WIDTH } from "@/lib/layout";
import type {
  CodeNode,
  Granularity,
  GraphNodePayload,
  GraphResponse,
  NodeDetailResponse,
} from "@/types/repomap";
import { NodeInspectorDrawer } from "./NodeInspectorDrawer";

interface BlastRadiusGraphProps {
  graph: GraphResponse | null;
  symbols: CodeNode[];
  topRiskNodeId: string | null;
  granularity: Granularity;
  focusNodeId: string | null;
  hops: number;
  selectedDetail: NodeDetailResponse | null;
  detailLoading: boolean;
  graphLoading: boolean;
  onGranularityChange: (g: Granularity) => void;
  onFocusChange: (nodeId: string | null) => void;
  onJumpToNode: (nodeId: string) => void;
  onHopsChange: (hops: number) => void;
  onCloseDrawer: () => void;
  onAskWhatBreaks: (nodeId: string) => void;
  onOpenCommandPalette?: () => void;
}

type RepoNodeData = GraphNodePayload & Record<string, unknown>;

function getRoleStyles(role: GraphNodePayload["role"], hop: number | null) {
  if (role === "target") {
    return {
      cardClass:
        "bg-[#10131B] border border-[#262E40] border-l-[3px] border-l-[#3B82F6]",
      iconClass: "text-[#3B82F6]",
      badge: "SELECTED",
      badgeClass: "border-[#3B82F6]/50 bg-[#0F172A] text-[#93C5FD]",
    };
  }
  if (role === "upstream_breakage") {
    const isDirect = hop === 1;
    return {
      cardClass: isDirect
        ? "bg-[#171116] border border-[#262E40] border-l-[3px] border-l-[#EF4444]"
        : "bg-[#171410] border border-[#262E40] border-l-[3px] border-l-[#F59E0B]",
      iconClass: isDirect ? "text-[#EF4444]" : "text-[#F59E0B]",
      badge: isDirect ? "DIRECT BREAK · 1S" : `RIPPLE · ${hop ?? 2}S`,
      badgeClass: isDirect
        ? "border-[#EF4444]/50 bg-[#1C1114] text-[#FCA5A5]"
        : "border-[#F59E0B]/50 bg-[#1C160F] text-[#FCD34D]",
    };
  }
  if (role === "downstream_dep") {
    return {
      cardClass:
        "bg-[#0F1716] border border-[#262E40] border-l-[3px] border-l-[#10B981]",
      iconClass: "text-[#10B981]",
      badge: "RELIES ON",
      badgeClass: "border-[#10B981]/50 bg-[#0D1A16] text-[#6EE7B7]",
    };
  }
  return {
    cardClass:
      "bg-[#10131B] border border-[#262E40] border-l-[3px] border-l-[#3F485E] hover:border-[#333D54]",
    iconClass: "text-[#9A9AA2]",
    badge: null,
    badgeClass: "",
  };
}

const RepoNodeCard = React.memo(function RepoNodeCard({
  data,
}: NodeProps<Node<RepoNodeData>>) {
  const styles = getRoleStyles(data.role, data.hop);
  const callerCount = data.in_degree ?? 0;
  const subLabel =
    data.type === "file"
      ? `${data.file_path} · ${callerCount} ${callerCount === 1 ? "caller" : "callers"}`
      : data.file_path;

  const Icon =
    data.type === "file"
      ? FileCode2
      : data.type === "class"
      ? Box
      : FunctionSquare;

  return (
    <div
      style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}
      className={`rounded-[2px] px-3 py-2 ${styles.cardClass}`}
      title={data.qualified_name}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2 !w-2 !rounded-[1px] !border-[#0A0A0C] !bg-[#9A9AA2]"
      />
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-[2px] border border-[#232938] bg-[#0A0C12] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-[#9A9AA2]">
          <Icon className={`h-3 w-3 ${styles.iconClass}`} />
          {data.type}
        </span>
        {styles.badge ? (
          <span
            className={`truncate rounded-[2px] border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide ${styles.badgeClass}`}
          >
            {styles.badge}
          </span>
        ) : (
          <span className="font-mono text-[11px] text-[#9A9AA2]">
            Risk {Math.round(data.risk_score)}
          </span>
        )}
      </div>
      <div className="mt-1 truncate font-mono text-xs font-medium text-[#F3F3EF]">
        {data.name}
      </div>
      <div className="truncate font-mono text-[11px] text-[#9A9AA2]" title={subLabel}>
        {subLabel}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2 !w-2 !rounded-[1px] !border-[#0A0A0C] !bg-[#9A9AA2]"
      />
    </div>
  );
});

const nodeTypes = { repoNode: RepoNodeCard };

interface GraphCanvasProps {
  baseNodes: Node<RepoNodeData>[];
  baseEdges: Edge[];
  symbolLines: Map<string, { start: number; end: number }>;
  focusNodeId: string | null;
  granularity: Granularity;
  hops: number;
  onSelectNode: (nodeId: string) => void;
}

function GraphCanvas({
  baseNodes,
  baseEdges,
  symbolLines,
  focusNodeId,
  granularity,
  hops,
  onSelectNode,
}: GraphCanvasProps) {
  const { fitView, zoomIn, zoomOut } = useReactFlow();
  const { zoom } = useViewport();
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [radarOpen, setRadarOpen] = useState(false);

  // Close radar automatically when switching to a large graph (>18 nodes) to keep canvas clean
  useEffect(() => {
    if (baseNodes.length > 18) {
      setRadarOpen(false);
    }
  }, [baseNodes.length, focusNodeId, granularity]);

  // Smart Initial Camera Focus: scope to target + hop===1 on dense graphs (>18 nodes)
  useEffect(() => {
    if (baseNodes.length === 0) return;
    const raf = requestAnimationFrame(() => {
      if (focusNodeId && baseNodes.length > 18) {
        const focusCluster = baseNodes.filter(
          (n) =>
            n.data.role === "target" ||
            (n.data.role === "upstream_breakage" && n.data.hop === 1) ||
            (n.data.role === "downstream_dep" && n.data.hop === 1)
        );
        if (focusCluster.length > 0) {
          void fitView({
            nodes: focusCluster,
            padding: 0.28,
            duration: 450,
            minZoom: 0.65,
            maxZoom: 1.05,
          });
          return;
        }
      }
      void fitView({
        padding: 0.22,
        duration: 450,
        minZoom: 0.35,
        maxZoom: 1.05,
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [baseNodes, focusNodeId, granularity, hops, fitView]);

  const { connectedNodes, connectedEdges } = useMemo(() => {
    if (!hoveredNodeId) {
      return { connectedNodes: null, connectedEdges: null };
    }
    const nSet = new Set<string>([hoveredNodeId]);
    const eSet = new Set<string>();
    for (const e of baseEdges) {
      if (e.source === hoveredNodeId || e.target === hoveredNodeId) {
        eSet.add(e.id);
        nSet.add(e.source);
        nSet.add(e.target);
      }
    }
    return { connectedNodes: nSet, connectedEdges: eSet };
  }, [hoveredNodeId, baseEdges]);

  const displayNodes = useMemo(() => {
    if (!connectedNodes) return baseNodes;
    return baseNodes.map((n) => {
      const isConnected = connectedNodes.has(n.id);
      return {
        ...n,
        className: isConnected ? "opacity-100" : "opacity-30",
        style: {
          ...n.style,
          opacity: isConnected ? 1 : 0.32,
        },
      };
    });
  }, [baseNodes, connectedNodes]);

  const displayEdges = useMemo(() => {
    const allowDefaultAnimation = baseEdges.length <= 20;
    return baseEdges.map((e) => {
      const isBlast = Boolean(e.data?.isBlast);
      const isDownstream = Boolean(e.data?.isDownstream);
      const isHoveredConn = connectedEdges ? connectedEdges.has(e.id) : false;

      if (connectedEdges) {
        const highlightStroke = isBlast ? "#EF4444" : "#3B82F6";
        return {
          ...e,
          animated: isHoveredConn,
          className: isHoveredConn ? "edge-dash-flow" : undefined,
          style: {
            stroke: isHoveredConn ? highlightStroke : isBlast ? "#EF4444" : "#3F3F46",
            strokeWidth: isHoveredConn ? 2.5 : 1.25,
            strokeDasharray: isHoveredConn ? "6 6" : undefined,
            opacity: isHoveredConn ? 1 : 0.12,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: isHoveredConn ? highlightStroke : "#3F3F46",
            width: 15,
            height: 15,
          },
        };
      }

      const defaultStroke = isBlast
        ? "#EF4444"
        : isDownstream
        ? "#10B981"
        : "#3F3F46";
      const animateBlast = isBlast && allowDefaultAnimation;

      return {
        ...e,
        animated: false,
        className: animateBlast ? "edge-dash-flow" : undefined,
        style: {
          stroke: defaultStroke,
          strokeWidth: isBlast ? 2 : isDownstream ? 1.6 : 1.25,
          strokeDasharray: animateBlast ? "6 6" : undefined,
          opacity: 1,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: defaultStroke,
          width: 15,
          height: 15,
        },
      };
    });
  }, [baseEdges, connectedEdges]);

  const handleCenterTarget = () => {
    const focusCluster = baseNodes.filter(
      (n) =>
        n.data.role === "target" ||
        (n.data.role === "upstream_breakage" && n.data.hop === 1) ||
        (n.data.role === "downstream_dep" && n.data.hop === 1)
    );
    void fitView({
      nodes: focusCluster.length > 0 ? focusCluster : baseNodes,
      padding: 0.28,
      duration: 450,
      minZoom: 0.65,
      maxZoom: 1.05,
    });
  };

  const hoveredNodeData = useMemo(() => {
    if (!hoveredNodeId) return null;
    return baseNodes.find((n) => n.id === hoveredNodeId)?.data ?? null;
  }, [hoveredNodeId, baseNodes]);

  const hoveredSpan = hoveredNodeData ? symbolLines.get(hoveredNodeData.id) : undefined;

  return (
    <div
      className="relative h-full w-full bg-[#0D1017]"
      data-hovered-node={hoveredNodeId ?? ""}
    >
      {/* Floating Node Hover Tooltip (Zero-blur 60fps overlay) */}
      {hoveredNodeData && (
        <div className="pointer-events-none absolute left-3 top-3 z-20 max-w-sm rounded-[2px] border border-[#232938] bg-[#0D0F14] px-3 py-2 shadow-xl">
          <div className="flex items-center justify-between gap-3 font-mono text-[11px]">
            <span className="truncate font-semibold text-[#F3F3EF]">
              {hoveredNodeData.name}
            </span>
            <span className="shrink-0 rounded-[2px] border border-[#232938] bg-[#12151D] px-1.5 py-0.5 text-[10px] text-[#93C5FD]">
              Risk {Math.round(hoveredNodeData.risk_score)}/100
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-[10px] text-[#8E8E9A]">
            {hoveredNodeData.file_path}
            {hoveredSpan ? ` · L${hoveredSpan.start}–L${hoveredSpan.end}` : ""}
          </div>
          <div className="mt-1 font-mono text-[10px] text-[#3B82F6]">
            Click to focus blast radius
          </div>
        </div>
      )}

      <ReactFlow
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        onNodeClick={(_event, node) => onSelectNode(node.id)}
        onNodeMouseEnter={(_event, node) => setHoveredNodeId(node.id)}
        onNodeMouseLeave={() => setHoveredNodeId(null)}
        onlyRenderVisibleElements={true}
        zoomOnScroll={true}
        zoomOnPinch={true}
        panOnDrag={true}
        minZoom={0.1}
        maxZoom={2.5}
        nodesDraggable={true}
        elementsSelectable={true}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.25}
          color="#2B3347"
        />
        <Controls />

        {/* Bottom-Right Floating Topology HUD & Collapsible Radar */}
        <div className="pointer-events-auto absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
          {radarOpen && (
            <div className="overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14] p-1">
              <MiniMap
                style={{
                  position: "static",
                  width: 220,
                  height: 140,
                  margin: 0,
                  backgroundColor: "#0D0F14",
                  border: "none",
                }}
                maskColor="rgba(10, 10, 12, 0.72)"
                nodeColor={(node) => {
                  const data = node.data as RepoNodeData | undefined;
                  if (data?.role === "target") return "#3B82F6";
                  if (data?.role === "upstream_breakage") {
                    return data.hop === 1 ? "#EF4444" : "#F59E0B";
                  }
                  if (data?.role === "downstream_dep") return "#10B981";
                  return "#52525B";
                }}
                nodeStrokeColor="#0A0A0C"
                nodeStrokeWidth={2}
                pannable
                zoomable
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1 rounded-[2px] border border-[#1E2330] bg-[#0D0F14] p-1 font-mono text-[11px] text-[#F3F3EF]">
            {focusNodeId && (
              <button
                type="button"
                onClick={handleCenterTarget}
                className="inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-[#F3F3EF] transition-colors hover:bg-[#12151D] hover:text-[#3B82F6]"
                title="Fly camera to selected node and direct callers"
              >
                <Crosshair className="h-3 w-3 text-[#3B82F6]" />
                <span>Center Target</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void fitView({ padding: 0.2, duration: 450 })}
              className="inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-[#9A9AA2] transition-colors hover:bg-[#12151D] hover:text-[#F3F3EF]"
              title="Zoom to fit entire graph"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Fit All</span>
            </button>

            <span className="h-3.5 w-px bg-[#232938]" />

            <button
              type="button"
              onClick={() => void zoomOut({ duration: 200 })}
              className="rounded-[2px] p-1 text-[#9A9AA2] transition-colors hover:bg-[#12151D] hover:text-[#F3F3EF]"
              aria-label="Zoom out"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[40px] text-center text-[#9A9AA2]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => void zoomIn({ duration: 200 })}
              className="rounded-[2px] p-1 text-[#9A9AA2] transition-colors hover:bg-[#12151D] hover:text-[#F3F3EF]"
              aria-label="Zoom in"
            >
              <Plus className="h-3 w-3" />
            </button>

            <span className="h-3.5 w-px bg-[#232938]" />

            <button
              type="button"
              onClick={() => setRadarOpen((v) => !v)}
              aria-pressed={radarOpen}
              className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 transition-colors ${
                radarOpen
                  ? "bg-[#2563EB] text-[#F3F3EF]"
                  : "text-[#9A9AA2] hover:bg-[#12151D] hover:text-[#F3F3EF]"
              }`}
              title="Toggle collapsible Radar MiniMap"
            >
              <Radar className="h-3 w-3" />
              <span>Radar</span>
            </button>
          </div>
        </div>
      </ReactFlow>
    </div>
  );
}

export function BlastRadiusGraph({
  graph,
  symbols,
  topRiskNodeId,
  granularity,
  focusNodeId,
  hops,
  selectedDetail,
  detailLoading,
  graphLoading,
  onGranularityChange,
  onFocusChange,
  onJumpToNode,
  onHopsChange,
  onCloseDrawer,
  onAskWhatBreaks,
  onOpenCommandPalette,
}: BlastRadiusGraphProps) {
  const [symbolFilter, setSymbolFilter] = useState("");

  const symbolLines = useMemo(() => {
    const map = new Map<string, { start: number; end: number }>();
    for (const s of symbols) {
      map.set(s.id, { start: s.start_line, end: s.end_line });
    }
    return map;
  }, [symbols]);

  const { fileOptions, functionOptions } = useMemo(() => {
    const q = symbolFilter.trim().toLowerCase();
    const matches = (s: CodeNode) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.qualified_name.toLowerCase().includes(q) ||
      s.file_path.toLowerCase().includes(q);

    const files = symbols.filter((s) => s.type === "file" && matches(s)).slice(0, 120);
    const funcs = symbols.filter((s) => s.type !== "file" && matches(s)).slice(0, 180);
    return { fileOptions: files, functionOptions: funcs };
  }, [symbols, symbolFilter]);

  const { layoutedNodes, layoutedEdges } = useMemo(() => {
    if (!graph) return { layoutedNodes: [], layoutedEdges: [] };

    const rfNodes: Node<RepoNodeData>[] = graph.nodes.map((n) => ({
      id: n.id,
      type: "repoNode",
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      position: { x: 0, y: 0 },
      data: { ...n },
    }));

    const nodeRoles = new Map(graph.nodes.map((n) => [n.id, n.role]));

    const rfEdges: Edge[] = graph.edges.map((e) => {
      const srcRole = nodeRoles.get(e.source);
      const tgtRole = nodeRoles.get(e.target);
      const isBlast =
        Boolean(e.is_blast_path) ||
        (srcRole === "upstream_breakage" &&
          (tgtRole === "target" || tgtRole === "upstream_breakage"));
      const isDownstream =
        (srcRole === "target" || srcRole === "downstream_dep") &&
        tgtRole === "downstream_dep";

      return {
        id: e.id,
        source: e.source,
        target: e.target,
        type: "smoothstep",
        data: { isBlast, isDownstream },
      };
    });

    const laidOut = layoutGraphWithDagre(rfNodes, rfEdges, "LR");
    return { layoutedNodes: laidOut.nodes, layoutedEdges: laidOut.edges };
  }, [graph]);

  const focusedNode = useMemo(() => {
    if (!focusNodeId) return null;
    return (
      symbols.find((s) => s.id === focusNodeId) ??
      graph?.nodes.find((n) => n.id === focusNodeId) ??
      null
    );
  }, [focusNodeId, symbols, graph]);

  const { upstreamCount, downstreamCount } = useMemo(() => {
    if (!graph) return { upstreamCount: 0, downstreamCount: 0 };
    let up = 0;
    let down = 0;
    for (const n of graph.nodes) {
      if (n.role === "upstream_breakage") up += 1;
      else if (n.role === "downstream_dep") down += 1;
    }
    return { upstreamCount: up, downstreamCount: down };
  }, [graph]);

  const unitSingular = granularity === "file" ? "file" : "function";
  const unitPlural = granularity === "file" ? "files" : "functions";

  const handleDepthClick = (nextHops: number) => {
    if (!focusNodeId && topRiskNodeId) {
      onHopsChange(nextHops);
      onJumpToNode(topRiskNodeId);
      return;
    }
    onHopsChange(nextHops);
  };

  return (
    <div className="space-y-3">
      {/* Control Bar & Legend */}
      <div className="overflow-hidden rounded-[2px] border border-[#1E2330] bg-[#0D0F14]">
        <div className="flex flex-col gap-3 border-b border-[#1E2330] px-4 py-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 hidden font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3B82F6] sm:inline">
              02 / TOPOLOGY
            </span>
            <div className="inline-flex rounded-[2px] border border-[#232938] bg-[#12151D] p-0.5">
              <button
                type="button"
                onClick={() => onGranularityChange("file")}
                className={`rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  granularity === "file"
                    ? "bg-[#1D2434] text-[#F3F3EF]"
                    : "text-[#9A9AA2] hover:text-[#F3F3EF]"
                }`}
              >
                Files View
              </button>
              <button
                type="button"
                onClick={() => onGranularityChange("function")}
                className={`rounded-[2px] px-3 py-1.5 text-xs font-medium transition-colors ${
                  granularity === "function"
                    ? "bg-[#1D2434] text-[#F3F3EF]"
                    : "text-[#9A9AA2] hover:text-[#F3F3EF]"
                }`}
              >
                Functions View
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1">
              <span className="mr-1 text-[11px] text-[#9A9AA2]">Impact Depth:</span>
              {[1, 2, 3].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => handleDepthClick(h)}
                  className={`rounded-[2px] px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                    hops === h
                      ? "bg-[#2563EB] text-[#F3F3EF]"
                      : "text-[#9A9AA2] hover:bg-[#1D2434] hover:text-[#F3F3EF]"
                  }`}
                >
                  {h} {h === 1 ? "Step" : "Steps"}
                </button>
              ))}
            </div>

            {focusNodeId && (
              <button
                type="button"
                onClick={() => onFocusChange(null)}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#232938] bg-[#12151D] px-3 py-1.5 text-xs font-medium text-[#F3F3EF] transition-colors hover:border-[#333D54] hover:bg-[#181C26]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear Focus (Show Top Architecture)
              </button>
            )}
          </div>

          {/* Search / Jump Dropdown */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A9AA2]" />
              <input
                type="text"
                value={symbolFilter}
                onChange={(e) => setSymbolFilter(e.target.value)}
                placeholder="Filter files or functions..."
                className="w-full rounded-[2px] border border-[#232938] bg-[#12151D] py-1.5 pl-8 pr-2.5 text-xs text-[#F3F3EF] placeholder:text-[#9A9AA2]/70 focus:border-[#3B82F6] focus:outline-none sm:w-48"
              />
            </div>
            <select
              value={focusNodeId ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                if (val) {
                  onJumpToNode(val);
                } else {
                  onFocusChange(null);
                }
              }}
              className="max-w-xs truncate rounded-[2px] border border-[#232938] bg-[#12151D] px-2.5 py-1.5 font-mono text-xs text-[#F3F3EF] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="">Jump to a file or function...</option>
              {fileOptions.length > 0 && (
                <optgroup label="Files">
                  {fileOptions.map((sym) => (
                    <option key={sym.id} value={sym.id}>
                      {sym.file_path}
                    </option>
                  ))}
                </optgroup>
              )}
              {functionOptions.length > 0 && (
                <optgroup label="Functions & Classes">
                  {functionOptions.map((sym) => (
                    <option key={sym.id} value={sym.id}>
                      {sym.qualified_name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
        </div>

        {/* Always-Visible Plain-English Color Key */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2330] bg-[#0B0D12] px-4 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <span className="flex items-center gap-1.5 text-[#F3F3EF]">
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[#3B82F6]" />
              <strong>Selected File/Function</strong>
            </span>
            <span className="flex items-center gap-1.5 text-[#F3F3EF]">
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[#EF4444]" />
              <span>
                <strong>Breaks if Edited</strong>{" "}
                <span className="text-[#9A9AA2]">(Direct)</span>
              </span>
            </span>
            <span className="flex items-center gap-1.5 text-[#F3F3EF]">
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[#F59E0B]" />
              <span>
                <strong>Indirect Ripple Effect</strong>{" "}
                <span className="text-[#9A9AA2]">(2+ steps)</span>
              </span>
            </span>
            <span className="flex items-center gap-1.5 text-[#F3F3EF]">
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[#10B981]" />
              <strong>Used by Selection</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#9A9AA2]">
            {!focusNodeId && graph?.is_truncated && (
              <span className="rounded-[2px] border border-[#232938] bg-[#12151D] px-2 py-0.5 text-[10px] text-[#F3F3EF]">
                TOP {layoutedNodes.length} OF {graph.total_available_nodes}
              </span>
            )}
            <span>
              {graphLoading
                ? "UPDATING..."
                : `${layoutedNodes.length} NODES · ${layoutedEdges.length} EDGES`}
            </span>
          </div>
        </div>

        {/* Accurate Top Context Banner */}
        <div className="flex items-center gap-2 bg-[#12151D] px-4 py-2 text-xs text-[#9A9AA2]">
          <Info className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" />
          {focusedNode ? (
            <p className="truncate">
              Inspecting{" "}
              <strong className="font-mono text-[#F3F3EF]">
                {focusedNode.name}
              </strong>{" "}
              —{" "}
              <strong className="text-[#EF4444]">
                {graph?.total_upstream_count ?? upstreamCount}
              </strong>{" "}
              {(graph?.total_upstream_count ?? upstreamCount) === 1
                ? `${unitSingular} breaks if edited`
                : `${unitPlural} break if edited`}
              {(graph?.total_upstream_count ?? upstreamCount) > upstreamCount
                ? ` (showing top ${upstreamCount} highest-impact)`
                : ""}{" "}
              · Relies on{" "}
              <strong className="text-[#10B981]">
                {graph?.total_downstream_count ?? downstreamCount}
              </strong>{" "}
              {(graph?.total_downstream_count ?? downstreamCount) === 1
                ? unitSingular
                : unitPlural}
            </p>
          ) : (
            <p>
              Hover any node to spotlight its connections, or click to zoom into its
              blast radius.
            </p>
          )}
        </div>
      </div>

      {/* Distinct Recessed Map Viewport Stage + Spring Inspector Drawer */}
      <div className="relative flex h-[calc(100vh-190px)] min-h-[540px] w-full flex-col overflow-hidden rounded-[2px] border border-[#272D3D] bg-[#0D1017] shadow-[inset_0_2px_18px_rgba(0,0,0,0.7)] lg:flex-row">
        <div className="flex min-h-[360px] min-w-0 flex-1 flex-col">
          {/* Enhanced Viewport Title Strip with Live Telemetry Badges */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232938] bg-[#131722] px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span className="rounded-[2px] border border-[#272D3D] bg-[#0D1017] px-2 py-0.5 text-[#93C5FD]">
                MODE: {granularity === "file" ? "FILES" : "FUNCTIONS"}
              </span>
              <span className="rounded-[2px] border border-[#272D3D] bg-[#0D1017] px-2 py-0.5 text-[#F3F3EF]">
                DEPTH: {hops} {hops === 1 ? "STEP" : "STEPS"}
              </span>
              <span className="rounded-[2px] border border-[#272D3D] bg-[#0D1017] px-2 py-0.5 text-[#8E8E9A]">
                VISIBLE: {layoutedNodes.length} NODES · {layoutedEdges.length} EDGES
              </span>
            </div>

            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#272D3D] bg-[#0D1017] px-2.5 py-1 font-mono text-[10px] text-[#F3F3EF] transition-colors hover:border-[#3B82F6] hover:text-[#93C5FD]"
              >
                <Search className="h-3 w-3 text-[#38BDF8]" />
                <span>Jump to Symbol</span>
              </button>
            )}
          </div>

          <div className="relative min-h-0 flex-1">
            {layoutedNodes.length === 0 && !graphLoading ? (
              <div className="flex h-full items-center justify-center p-6 text-center text-xs text-[#9A9AA2]">
                No {granularity === "function" ? "function call" : "file"} nodes matched
                this selection. Try switching views or clicking Clear Focus.
              </div>
            ) : (
              <ReactFlowProvider>
                <GraphCanvas
                  baseNodes={layoutedNodes}
                  baseEdges={layoutedEdges}
                  symbolLines={symbolLines}
                  focusNodeId={focusNodeId}
                  granularity={granularity}
                  hops={hops}
                  onSelectNode={(id) => onFocusChange(id)}
                />
              </ReactFlowProvider>
            )}
          </div>
        </div>

        <AnimatePresence>
          {(selectedDetail || detailLoading) && (
            <NodeInspectorDrawer
              detail={selectedDetail}
              loading={detailLoading}
              onClose={onCloseDrawer}
              onSelectNode={(id) => onFocusChange(id)}
              onAskWhatBreaks={onAskWhatBreaks}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
