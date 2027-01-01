"use client";

import React, { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { useSystem } from "@/lib/SystemContext";
import { PrivacyValue } from "@/components/ui/privacy-value";
import { cn } from "@/lib/utils";
import {
  PieChart,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  Activity,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { t as tr, getLocale } from "@/lib/i18n"

export interface TreemapAsset {
  id: string;
  symbol: string | null;
  asset_name: string;
  asset_type: "stock_etf" | "crypto" | "cash_equivalent" | "commodity" | "other";
  quantity: number;
  buy_price: number;
  current_price: number;
  currency: string;
  metadata?: {
    change24h?: number;
    native_price?: number;
    native_currency?: string;
    fx_rate?: number;
    fx_change_24h?: number;
    [key: string]: any;
  };
}

interface TreemapNode {
  asset: TreemapAsset;
  valuation: number;
  weight: number; // 0 to 1
  allocationPct: number; // 0 to 100
  change24h: number;
  totalPnlPct: number;
  effectiveChange: number;
  x: number; // 0 to 100%
  y: number; // 0 to 100%
  w: number; // 0 to 100%
  h: number; // 0 to 100%
}

// Preloaded & CDN Icons for clean high-res asset rendering
const PRELOADED_ICONS: Record<string, string> = {
  BTC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/btc.svg",
  ETH: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/eth.svg",
  SOL: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/sol.svg",
  ADA: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/ada.svg",
  XRP: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/xrp.svg",
  BNB: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/bnb.svg",
  LINK: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/link.svg",
  DOGE: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/doge.svg",
  DOT: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/dot.svg",
  AVAX: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/avax.svg",
  MATIC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/matic.svg",
  POL: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/matic.svg",
  SHIB: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/shib.svg",
  UNI: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/uni.svg",
  LTC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/ltc.svg",
  NEAR: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/near.svg",
  ATOM: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/atom.svg",
  USDT: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/usdt.svg",
  USDC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/usdc.svg",

  AAPL: "https://assets.parqet.com/logos/symbol/AAPL?format=png",
  MSFT: "https://assets.parqet.com/logos/symbol/MSFT?format=png",
  NVDA: "https://assets.parqet.com/logos/symbol/NVDA?format=png",
  TSLA: "https://assets.parqet.com/logos/symbol/TSLA?format=png",
  AMZN: "https://assets.parqet.com/logos/symbol/AMZN?format=png",
  GOOGL: "https://assets.parqet.com/logos/symbol/GOOGL?format=png",
  GOOG: "https://assets.parqet.com/logos/symbol/GOOG?format=png",
  META: "https://assets.parqet.com/logos/symbol/META?format=png",
  AMD: "https://assets.parqet.com/logos/symbol/AMD?format=png",
  NFLX: "https://assets.parqet.com/logos/symbol/NFLX?format=png",
  NBIS: "https://assets.parqet.com/logos/symbol/NBIS?format=png",
  CRDO: "https://assets.parqet.com/logos/symbol/CRDO?format=png",
  AMKR: "https://assets.parqet.com/logos/symbol/AMKR?format=png",
  IOT: "https://assets.parqet.com/logos/symbol/IOT?format=png",
  PLTR: "https://assets.parqet.com/logos/symbol/PLTR?format=png",
  SPY: "https://assets.parqet.com/logos/symbol/SPY?format=png",
  QQQ: "https://assets.parqet.com/logos/symbol/QQQ?format=png",
  VOO: "https://assets.parqet.com/logos/symbol/VOO?format=png",
  VTI: "https://assets.parqet.com/logos/symbol/VTI?format=png",
  "VWCE.DE": "https://assets.parqet.com/logos/symbol/VWCE.DE?format=png",
  "SXR8.DE": "https://assets.parqet.com/logos/symbol/SXR8.DE?format=png",
  COIN: "https://assets.parqet.com/logos/symbol/COIN?format=png",
  DIS: "https://assets.parqet.com/logos/symbol/DIS?format=png",
  ARM: "https://assets.parqet.com/logos/symbol/ARM?format=png",
  UBER: "https://assets.parqet.com/logos/symbol/UBER?format=png",
  INTC: "https://assets.parqet.com/logos/symbol/INTC?format=png",
};

function TreemapAssetIcon({
  symbol,
  assetType,
  name,
  className,
}: {
  symbol?: string | null;
  assetType: string;
  name: string;
  className?: string;
}) {
  const [imgError, setImgError] = useState(false);
  const cleanSym = (symbol || "").toUpperCase().trim();

  const imageUrl = useMemo(() => {
    if (!cleanSym || imgError) return null;
    if (PRELOADED_ICONS[cleanSym]) return PRELOADED_ICONS[cleanSym];
    if (assetType === "crypto") {
      return `https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/${cleanSym.toLowerCase()}.svg`;
    }
    if (assetType === "stock_etf") {
      return `https://assets.parqet.com/logos/symbol/${cleanSym}?format=png`;
    }
    return null;
  }, [cleanSym, assetType, imgError]);

  if (imageUrl && !imgError) {
    return (
      <div className={cn("h-7 w-7 rounded-xl border border-white/10 bg-black/60 flex items-center justify-center shrink-0 p-0.5 overflow-hidden shadow-xs", className)}>
        <img
          src={imageUrl}
          alt={name}
          loading="eager"
          className="h-full w-full object-contain rounded-lg"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div className={cn("h-7 w-7 rounded-xl border border-white/10 bg-black/60 flex items-center justify-center shrink-0 font-mono text-[10px] font-bold uppercase text-foreground/90", className)}>
      {cleanSym ? cleanSym.slice(0, 3) : name.slice(0, 2).toUpperCase()}
    </div>
  );
}

/**
 * Dynamic Continuous Color Generator:
 * Calibrated so +15.0% maps to the peak "best" vibrant emerald green glow,
 * and -15.0% maps to the peak intense crimson rose glow with high dynamic contrast.
 */
function getDynamicHeatmapStyle(changePct: number, isHovered: boolean = false, maxBenchmark: number = 15.0) {
  if (changePct === 0 || isNaN(changePct)) {
    return {
      backgroundColor: isHovered ? "rgba(39, 39, 42, 0.70)" : "rgba(39, 39, 42, 0.45)",
      borderColor: isHovered ? "rgba(113, 113, 122, 0.8)" : "rgba(63, 63, 70, 0.5)",
      color: "#a1a1aa",
      shadow: "none",
    };
  }

  const abs = Math.abs(changePct);
  // Benchmark: maxBenchmark is 1.0 (maximum peak saturation & illumination)
  const t = Math.min(1.0, Math.max(0.04, abs / maxBenchmark));

  if (changePct > 0) {
    // Green scale: 0.5% (dark forest) -> 5% (emerald) -> 10% (vibrant) -> 15%+ (peak neon emerald glow)
    const bgAlpha = (0.14 + t * 0.58).toFixed(3); // 0.16 to 0.72
    const borderAlpha = (0.28 + t * 0.72).toFixed(3); // 0.30 to 1.00

    let textColor = "#34d399";
    if (t >= 0.75) textColor = "#a7f3d0"; // 11.25% - 15%+ peak bright neon mint
    else if (t >= 0.45) textColor = "#6ee7b7"; // 6.75% - 11.25% vibrant emerald
    else if (t >= 0.20) textColor = "#34d399"; // 3.0% - 6.75% medium emerald
    else textColor = "#10b981"; // 0% - 3.0% standard emerald

    const shadow = t > 0.30 
      ? `0 0 ${Math.round(8 + t * 20)}px rgba(16, 185, 129, ${(t * 0.60).toFixed(2)})` 
      : "none";

    return {
      backgroundColor: `rgba(16, 185, 129, ${isHovered ? Math.min(0.85, parseFloat(bgAlpha) + 0.12).toFixed(3) : bgAlpha})`,
      borderColor: `rgba(16, 185, 129, ${isHovered ? "1.0" : borderAlpha})`,
      color: textColor,
      shadow,
    };
  } else {
    // Red scale: 0.5% (dark wine) -> 5% (ruby) -> 10% (crimson) -> 15%+ (peak neon rose glow)
    const bgAlpha = (0.14 + t * 0.58).toFixed(3); // 0.16 to 0.72
    const borderAlpha = (0.28 + t * 0.72).toFixed(3); // 0.30 to 1.00

    let textColor = "#fb7185";
    if (t >= 0.75) textColor = "#fecdd3"; // -11.25% to -15%+ peak bright neon rose
    else if (t >= 0.45) textColor = "#fda4af"; // -6.75% to -11.25% vibrant rose
    else if (t >= 0.20) textColor = "#fb7185"; // -3.0% to -6.75% medium rose
    else textColor = "#f43f5e"; // 0% to -3.0% standard rose

    const shadow = t > 0.30 
      ? `0 0 ${Math.round(8 + t * 20)}px rgba(244, 63, 94, ${(t * 0.60).toFixed(2)})` 
      : "none";

    return {
      backgroundColor: `rgba(244, 63, 94, ${isHovered ? Math.min(0.85, parseFloat(bgAlpha) + 0.12).toFixed(3) : bgAlpha})`,
      borderColor: `rgba(244, 63, 94, ${isHovered ? "1.0" : borderAlpha})`,
      color: textColor,
      shadow,
    };
  }
}

/**
 * Standard Squarified Treemap Algorithm (Bruls, Huizing, van Wijk)
 * Computes optimal aspect-ratio rectangles for arbitrary weight distributions.
 */
function computeSquarifiedTreemap(
  items: { asset: TreemapAsset; valuation: number; change24h: number; totalPnlPct: number }[],
  containerWidth: number,
  containerHeight: number,
  colorMode: "24h" | "total"
): TreemapNode[] {
  if (!items || items.length === 0) return [];

  const totalValuation = items.reduce((sum, item) => sum + Math.max(0.001, item.valuation), 0);
  if (totalValuation <= 0) return [];

  // Sort descending by valuation
  const sorted = [...items].sort((a, b) => b.valuation - a.valuation);

  const containerArea = containerWidth * containerHeight;
  const normalizedAreas = sorted.map((item) => {
    const val = Math.max(0.001, item.valuation);
    return (val / totalValuation) * containerArea;
  });

  const nodes: TreemapNode[] = [];

  function worstAspectRatio(rowAreas: number[], sideLength: number): number {
    if (!rowAreas.length || sideLength <= 0) return Infinity;
    const rowSum = rowAreas.reduce((a, b) => a + b, 0);
    if (rowSum <= 0) return Infinity;
    const s2 = rowSum * rowSum;
    const side2 = sideLength * sideLength;

    let worst = 0;
    for (const a of rowAreas) {
      if (a <= 0) continue;
      const r1 = (side2 * a) / s2;
      const r2 = s2 / (side2 * a);
      const r = Math.max(r1, r2);
      if (r > worst) worst = r;
    }
    return worst;
  }

  function layoutRow(
    rowItems: (typeof sorted)[0][],
    rowAreas: number[],
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): [number, number, number, number] {
    const rowSum = rowAreas.reduce((a, b) => a + b, 0);
    if (rowSum <= 0) return [rx, ry, rw, rh];

    if (rw < rh) {
      // Row along width rw
      const rowHeight = rw > 0 ? rowSum / rw : 0;
      let currX = rx;
      rowItems.forEach((item, idx) => {
        const itemArea = rowAreas[idx];
        const itemWidth = rowHeight > 0 ? itemArea / rowHeight : 0;
        const weight = item.valuation / totalValuation;
        const effectiveChange = colorMode === "24h" ? item.change24h : item.totalPnlPct;
        nodes.push({
          asset: item.asset,
          valuation: item.valuation,
          weight,
          allocationPct: weight * 100,
          change24h: item.change24h,
          totalPnlPct: item.totalPnlPct,
          effectiveChange,
          x: (currX / containerWidth) * 100,
          y: (ry / containerHeight) * 100,
          w: (itemWidth / containerWidth) * 100,
          h: (rowHeight / containerHeight) * 100,
        });
        currX += itemWidth;
      });
      return [rx, ry + rowHeight, rw, Math.max(0, rh - rowHeight)];
    } else {
      // Row along height rh
      const rowWidth = rh > 0 ? rowSum / rh : 0;
      let currY = ry;
      rowItems.forEach((item, idx) => {
        const itemArea = rowAreas[idx];
        const itemHeight = rowWidth > 0 ? itemArea / rowWidth : 0;
        const weight = item.valuation / totalValuation;
        const effectiveChange = colorMode === "24h" ? item.change24h : item.totalPnlPct;
        nodes.push({
          asset: item.asset,
          valuation: item.valuation,
          weight,
          allocationPct: weight * 100,
          change24h: item.change24h,
          totalPnlPct: item.totalPnlPct,
          effectiveChange,
          x: (rx / containerWidth) * 100,
          y: (currY / containerHeight) * 100,
          w: (rowWidth / containerWidth) * 100,
          h: (itemHeight / containerHeight) * 100,
        });
        currY += itemHeight;
      });
      return [rx + rowWidth, ry, Math.max(0, rw - rowWidth), rh];
    }
  }

  let currRect: [number, number, number, number] = [0, 0, containerWidth, containerHeight];
  let currRowItems: (typeof sorted)[0][] = [];
  let currRowAreas: number[] = [];

  sorted.forEach((item, idx) => {
    const area = normalizedAreas[idx];
    const [, , rw, rh] = currRect;
    const side = Math.min(rw, rh);

    if (currRowAreas.length === 0) {
      currRowItems.push(item);
      currRowAreas.push(area);
    } else {
      const candidateRow = [...currRowAreas, area];
      if (worstAspectRatio(candidateRow, side) <= worstAspectRatio(currRowAreas, side)) {
        currRowItems.push(item);
        currRowAreas.push(area);
      } else {
        currRect = layoutRow(currRowItems, currRowAreas, ...currRect);
        currRowItems = [item];
        currRowAreas = [area];
      }
    }
  });

  if (currRowAreas.length > 0) {
    layoutRow(currRowItems, currRowAreas, ...currRect);
  }

  return nodes;
}

interface AssetAllocationTreemapProps {
  assets: TreemapAsset[];
  onSelectAsset?: (assetId: string) => void;
  className?: string;
}

export const AssetAllocationTreemap = React.memo(function AssetAllocationTreemap({
  assets,
  onSelectAsset,
  className,
}: AssetAllocationTreemapProps) {
  const { currency } = useSystem();
  const currencySymbol = currency === "USD" ? "$" : currency === "GBP" ? "£" : "€";
  const [isSeeAllOpen, setIsSeeAllOpen] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [colorMode, setColorMode] = useState<"24h" | "total">("24h");

  // Group and consolidate multiple tranches/positions of the same underlying asset into a single unified holding
  const preparedItems = useMemo(() => {
    const grouped = new Map<
      string,
      {
        asset: TreemapAsset;
        totalQty: number;
        totalValuation: number;
        totalCost: number;
        change24h: number;
        positionCount: number;
      }
    >();

    assets.forEach((asset) => {
      const qty = Number(asset.quantity || 0);
      const buyP = Number(asset.buy_price || 0);
      const currP = Number(asset.current_price || buyP);
      const valuation = Math.max(0, qty * currP);
      const costBasis = qty * buyP;
      const change24h = Number(asset.metadata?.change24h || 0);

      const groupKey = (asset.symbol ? asset.symbol.toUpperCase() : asset.asset_name.toUpperCase()).trim();

      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          asset,
          totalQty: qty,
          totalValuation: valuation,
          totalCost: costBasis,
          change24h,
          positionCount: 1,
        });
      } else {
        const existing = grouped.get(groupKey)!;
        existing.totalQty += qty;
        existing.totalValuation += valuation;
        existing.totalCost += costBasis;
        existing.positionCount += 1;
        if (asset.metadata?.change24h !== undefined) {
          existing.change24h = Number(asset.metadata.change24h);
        }
      }
    });

    return Array.from(grouped.values())
      .map(({ asset, totalQty, totalValuation, totalCost, change24h, positionCount }) => {
        const totalPnl = totalValuation - totalCost;
        const totalPnlPct = totalCost > 0 ? (totalPnl / totalCost) * 100 : 0;
        const avgBuyPrice = totalQty > 0 ? totalCost / totalQty : asset.buy_price;

        const consolidatedAsset: TreemapAsset = {
          ...asset,
          quantity: totalQty,
          buy_price: avgBuyPrice,
        };

        return {
          asset: consolidatedAsset,
          valuation: totalValuation,
          change24h,
          totalPnlPct,
          positionCount,
        };
      })
      .filter((item) => item.valuation > 0);
  }, [assets]);

  const totalPortfolioValuation = useMemo(() => {
    return preparedItems.reduce((sum, item) => sum + item.valuation, 0);
  }, [preparedItems]);

  // Compute Treemap layout using responsive aspect ratio coordinates (100 x 120)
  const treemapNodes = useMemo(() => {
    return computeSquarifiedTreemap(preparedItems, 100, 120, colorMode);
  }, [preparedItems, colorMode]);

  const sortedBreakdown = useMemo(() => {
    return [...preparedItems].sort((a, b) => b.valuation - a.valuation);
  }, [preparedItems]);

  return (
    <div
      className={cn(
        "space-y-4 border border-border ledger-border p-4 md:p-6 bg-card/20 relative rounded-[12px]",
        className
      )}
    >
      {/* 1. Header with subtle 24H vs All-Time Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/40 pb-3">
        <div className="space-y-0.5">
          <h3 className="text-xs sm:text-sm font-mono font-bold tracking-widest uppercase text-muted-foreground">{tr("ASSET ALLOCATION")}</h3>
          <p className="text-xs text-muted-foreground/80 leading-relaxed font-sans">
            {colorMode === "24h"
              ? tr("See the proportion of each asset in your portfolio and track its daily price changes")
              : tr("See the proportion of each asset in your portfolio and track its all-time return")}
          </p>
        </div>

        {/* Minimalist 24H / ALL-TIME Segment Control */}
        <div className="flex items-center border border-border ledger-border bg-card self-start sm:self-auto shrink-0 font-mono text-[9px] uppercase">
          <button
            type="button"
            onClick={() => setColorMode("24h")}
            className={cn(
              "px-3 py-1.5 transition-all cursor-pointer font-bold",
              colorMode === "24h"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            24H
          </button>
          <button
            type="button"
            onClick={() => setColorMode("total")}
            className={cn(
              "px-3 py-1.5 border-l border-border transition-all cursor-pointer font-bold",
              colorMode === "total"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            )}
          >{tr("ALL-TIME")}</button>
        </div>
      </div>

      {/* 2. Dynamic Heatmap Treemap Visualization */}
      {treemapNodes.length > 0 ? (
        <div className="relative w-full aspect-[4/5] sm:aspect-[4/3] min-h-[340px] max-h-[480px] bg-background/50 border border-border/60 p-0.5 rounded-[10px] overflow-hidden">
          {treemapNodes.map((node) => {
            const isHovered = hoveredNodeId === node.asset.id;
            const dynamicStyle = getDynamicHeatmapStyle(
              node.effectiveChange,
              isHovered,
              colorMode === "total" ? 30.0 : 15.0
            );
            const isPositive = node.effectiveChange >= 0;

            const displaySymbol = (
              node.asset.symbol ||
              node.asset.asset_name.slice(0, 6)
            ).toUpperCase();

            const absChangeStr = Math.abs(node.effectiveChange).toFixed(2);

            const isShortAndWide = node.h < 25;
            const isMicro = node.h < 16 || node.w < 15;

            return (
              <div
                key={node.asset.id}
                style={{
                  position: "absolute",
                  left: `${node.x}%`,
                  top: `${node.y}%`,
                  width: `${node.w}%`,
                  height: `${node.h}%`,
                  padding: "2px",
                }}
                className="transition-all duration-150"
              >
                <motion.div
                  whileHover={{ scale: 0.99 }}
                  whileTap={{ scale: 0.97 }}
                  onMouseEnter={() => setHoveredNodeId(node.asset.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onClick={() => onSelectAsset && onSelectAsset(node.asset.id)}
                  style={{
                    backgroundColor: dynamicStyle.backgroundColor,
                    borderColor: dynamicStyle.borderColor,
                    boxShadow: dynamicStyle.shadow,
                  }}
                  className={cn(
                    "h-full w-full rounded-[6px] border p-1 sm:p-1.5 cursor-pointer select-none transition-all duration-200 overflow-hidden relative group",
                    isShortAndWide
                      ? "flex flex-row items-center justify-center gap-2"
                      : "flex flex-col items-center justify-center text-center"
                  )}
                  title={tr("{displaySymbol}: {v1}% weight · {Total}: {isPositive}{v4}%", { displaySymbol: displaySymbol, v1: node.allocationPct.toFixed(1), Total: colorMode === "24h" ? "24H" : "Total", isPositive: isPositive ? "+" : "", v4: node.effectiveChange.toFixed(2) })}
                >
                  {/* Allocation % Label in top right */}
                  <div className="absolute top-1 right-1.5 text-[8px] sm:text-[9px] font-mono font-bold text-foreground/70 opacity-60 group-hover:opacity-100 transition-opacity pointer-events-none">
                    {node.allocationPct.toFixed(1)}%
                  </div>

                  {isShortAndWide ? (
                    /* Horizontal Row Layout for short wide tiles (e.g. NFLX) */
                    <div className="flex items-center justify-center gap-2 w-full min-w-0 pr-8">
                      <TreemapAssetIcon
                        symbol={node.asset.symbol}
                        assetType={node.asset.asset_type}
                        name={node.asset.asset_name}
                        className={isMicro ? "h-4 w-4 text-[8px]" : "h-5 w-5 sm:h-6 sm:w-6 text-[9px]"}
                      />
                      <div className="flex flex-col items-start justify-center min-w-0 leading-none">
                        <span className="font-bold text-[10.5px] sm:text-xs text-foreground uppercase tracking-wide truncate font-mono">
                          {displaySymbol}
                        </span>
                        <span
                          style={{ color: dynamicStyle.color }}
                          className="text-[9.5px] sm:text-[10.5px] font-mono font-bold tracking-tight mt-0.5 tabular-nums"
                        >
                          {isPositive ? "+" : "-"}
                          {absChangeStr}%
                        </span>
                      </div>
                    </div>
                  ) : (
                    /* Vertical Column Stack for standard and tall tiles */
                    <>
                      <TreemapAssetIcon
                        symbol={node.asset.symbol}
                        assetType={node.asset.asset_type}
                        name={node.asset.asset_name}
                        className={isMicro ? "h-5 w-5 text-[9px]" : "h-7 w-7 text-[10px]"}
                      />

                      <span className="font-bold text-xs sm:text-sm text-foreground uppercase tracking-wide truncate max-w-[95%] mt-1 font-mono">
                        {displaySymbol}
                      </span>

                      <span
                        style={{ color: dynamicStyle.color }}
                        className="text-[10px] sm:text-[11px] font-mono font-bold tracking-tight mt-0.5 tabular-nums"
                      >
                        {isPositive ? "+" : "-"}
                        {absChangeStr}%
                      </span>
                    </>
                  )}
                </motion.div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="h-44 border border-dashed border-border flex flex-col items-center justify-center text-center p-6 space-y-2 bg-secondary/10 font-mono">
          <Layers className="h-5 w-5 text-muted-foreground/40" />
          <p className="text-xs text-muted-foreground uppercase tracking-wider">{tr("NO ACTIVE PORTFOLIO POSITIONS")}</p>
          <p className="text-[10px] text-muted-foreground/60">{tr("Add holdings to generate live asset allocation treemap.")}</p>
        </div>
      )}

      {/* 3. Technical "See all" CTA Button */}
      <button
        type="button"
        onClick={() => setIsSeeAllOpen(true)}
        className="w-full rounded-[8px] surface-instrument hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] text-foreground font-mono text-[9px] sm:text-[10px] uppercase tracking-widest font-bold py-2.5 transition-all duration-150 flex items-center justify-center hover:border-foreground/30 cursor-pointer select-none active:scale-[0.99]"
      >{tr("SEE ALL ALLOCATIONS")}</button>

      {/* 4. Full Breakdown Dialog */}
      <Dialog open={isSeeAllOpen} onOpenChange={setIsSeeAllOpen}>
        <DialogContent className="bg-popover dark:bg-[#101015] border border-border dark:border-white/[0.12] rounded-2xl p-5 sm:p-6 font-mono text-xs w-[92vw] max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)]">
          <DialogHeader className="border-b border-border dark:border-white/[0.08] pb-3 mb-3 shrink-0">
            <div className="flex items-center justify-between pr-8">
              <div>
                <DialogTitle className="text-xs uppercase tracking-widest font-mono font-bold text-foreground">{tr("ASSET ALLOCATION BREAKDOWN")}</DialogTitle>
                <DialogDescription className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground mt-0.5">{tr("Portfolio weighting and performance dynamics")}</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Allocation List Content */}
          <div className="overflow-y-auto space-y-1.5 pr-1 scrollbar-thin">
            {sortedBreakdown.map((item) => {
              const weightPct =
                totalPortfolioValuation > 0
                  ? (item.valuation / totalPortfolioValuation) * 100
                  : 0;
              const is24hPos = item.change24h >= 0;
              const isTotalPos = item.totalPnlPct >= 0;

              return (
                <div
                  key={item.asset.id}
                  onClick={() => {
                    setIsSeeAllOpen(false);
                    if (onSelectAsset) onSelectAsset(item.asset.id);
                  }}
                  className="p-2.5 rounded-[10px] border border-border dark:border-white/[0.08] bg-foreground/[0.025] dark:bg-white/[0.025] hover:bg-foreground/[0.06] dark:hover:bg-white/[0.06] hover:border-foreground/25 dark:hover:border-white/[0.2] transition-all flex items-center justify-between gap-3 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <TreemapAssetIcon
                      symbol={item.asset.symbol}
                      assetType={item.asset.asset_type}
                      name={item.asset.asset_name}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs uppercase text-foreground font-mono truncate">
                          {item.asset.symbol || item.asset.asset_name}
                        </span>
                        <span className="text-[8.5px] font-mono text-muted-foreground px-1.5 py-0.5 rounded-[5px] bg-foreground/[0.06] dark:bg-white/[0.06] border border-border dark:border-white/[0.08] uppercase">
                          {item.asset.asset_type === "stock_etf" ? tr("STOCKS") : item.asset.asset_type.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate font-mono mt-0.5">
                        {item.asset.asset_name}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="font-bold text-xs text-foreground font-mono num-tabular">
                        <PrivacyValue>
                          {currencySymbol}
                          {item.valuation.toLocaleString(getLocale(), {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </PrivacyValue>
                      </span>
                      <span className="text-[9px] text-muted-foreground font-mono font-bold">
                        ({weightPct.toFixed(1)}%)
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-2 text-[9.5px] font-mono font-bold num-tabular">
                      <span className={cn(is24hPos ? "text-emerald-500" : "text-rose-500")}>
                        {is24hPos ? "+" : ""}{item.change24h.toFixed(2)}% (24H)
                      </span>
                      <span className="text-muted-foreground/40">·</span>
                      <span className={cn(isTotalPos ? "text-emerald-500" : "text-rose-500")}>
                        {isTotalPos ? "+" : ""}{item.totalPnlPct.toFixed(1)}{tr("% (ALL)")}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="border-t border-border dark:border-white/[0.08] pt-3 mt-3 flex items-center justify-between text-[11px] font-mono shrink-0">
            <span className="text-muted-foreground uppercase">{tr("TOTAL ALLOCATED")}</span>
            <span className="font-bold text-foreground">
              <PrivacyValue>
                {currencySymbol}
                {totalPortfolioValuation.toLocaleString(getLocale(), {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </PrivacyValue>
            </span>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
});
