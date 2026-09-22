"use client";

import { useState, useEffect, useMemo, useCallback, useTransition, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import { useSystem } from "@/lib/SystemContext";
import { getCurrencySymbol } from "@/lib/format";
import { PrivacyValue } from "@/components/ui/privacy-value";
import { ProLockOverlay } from "@/components/ProLockOverlay";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import PortfolioLoading from "@/app/portfolio/loading";
import { toast } from "sonner";
import { useCycleSwipe } from "@/hooks/useCycleSwipe";
import { CycleMobileBar } from "@/components/ui/cycle-mobile-bar";
import { SwipeCycleWrapper } from "@/components/ui/swipe-cycle-wrapper";
import { AssetAllocationTreemap } from "@/components/AssetAllocationTreemap";
import { syncWidgetData } from "@/lib/widget-sync";
import type { Cycle } from "@/lib/cycles";
import {
  TrendingUp,
  Coins,
  Landmark,
  Layers,
  Search,
  Plus,
  RefreshCw,
  Clock,
  Trash2,
  Edit2,
  X,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Loader2,
  Briefcase,
  CalendarDays,
  Globe,
  ArrowUpDown,
  LayoutList,
  LayoutGrid,
  Wallet,
  RotateCcw,
  Info,
  Ruler,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tilt } from "@/components/unlumen-ui/tilt";
import { ClippedCircle } from "@/components/unlumen-ui/clipped-circle";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Area as RechartsArea,
  AreaChart as RechartsAreaChart,
  CartesianGrid,
  ReferenceLine,
} from "recharts";

export interface PortfolioAsset {
  id: string;
  user_id: string;
  asset_name: string;
  symbol: string | null;
  asset_type: "stock_etf" | "crypto" | "cash_equivalent" | "commodity" | "other";
  quantity: number;
  buy_price: number;
  current_price: number;
  currency: string;
  institution?: string;
  notes?: string;
  metadata?: {
    change24h?: number;
    [key: string]: any;
  };
  created_at: string;
  updated_at: string;
}

export interface PortfolioSnapshot {
  id: string;
  snapshot_date: string;
  total_net_worth: number;
  liquid_cash: number;
  invested_capital: number;
  total_gain_loss: number;
  min_valuation?: number;
  max_valuation?: number;
  closing_valuation?: number;
  asset_breakdown: Record<string, { valuation: number; count: number }>;
}

interface PopularAssetPreset {
  id: string;
  name: string;
  symbol: string;
  type: "stock_etf" | "crypto" | "commodity" | "cash_equivalent";
  estPrice: number;
  badgeLabel: string;
}

export interface SearchAssetResult {
  id: string;
  name: string;
  symbol: string;
  type: "stock_etf" | "crypto" | "commodity" | "cash_equivalent" | "other";
  badgeLabel: string;
  exchange?: string;
  iconUrl?: string;
  currency?: string;
}

const POPULAR_PRESETS: PopularAssetPreset[] = [
  // Crypto
  { id: "btc", name: "Bitcoin", symbol: "BTC", type: "crypto", estPrice: 62000.0, badgeLabel: "CRYPTO" },
  { id: "eth", name: "Ethereum", symbol: "ETH", type: "crypto", estPrice: 3400.0, badgeLabel: "CRYPTO" },
  { id: "sol", name: "Solana", symbol: "SOL", type: "crypto", estPrice: 155.0, badgeLabel: "CRYPTO" },
  { id: "ada", name: "Cardano", symbol: "ADA", type: "crypto", estPrice: 0.45, badgeLabel: "CRYPTO" },
  { id: "xrp", name: "Ripple", symbol: "XRP", type: "crypto", estPrice: 0.58, badgeLabel: "CRYPTO" },
  { id: "bnb", name: "Binance Coin", symbol: "BNB", type: "crypto", estPrice: 580.0, badgeLabel: "CRYPTO" },
  { id: "link", name: "Chainlink", symbol: "LINK", type: "crypto", estPrice: 14.5, badgeLabel: "CRYPTO" },
  { id: "doge", name: "Dogecoin", symbol: "DOGE", type: "crypto", estPrice: 0.12, badgeLabel: "CRYPTO" },
  { id: "dot", name: "Polkadot", symbol: "DOT", type: "crypto", estPrice: 6.2, badgeLabel: "CRYPTO" },
  { id: "avax", name: "Avalanche", symbol: "AVAX", type: "crypto", estPrice: 24.5, badgeLabel: "CRYPTO" },
  { id: "matic", name: "Polygon", symbol: "MATIC", type: "crypto", estPrice: 0.42, badgeLabel: "CRYPTO" },
  { id: "shib", name: "Shiba Inu", symbol: "SHIB", type: "crypto", estPrice: 0.000018, badgeLabel: "CRYPTO" },
  { id: "uni", name: "Uniswap", symbol: "UNI", type: "crypto", estPrice: 7.8, badgeLabel: "CRYPTO" },
  { id: "ltc", name: "Litecoin", symbol: "LTC", type: "crypto", estPrice: 65.0, badgeLabel: "CRYPTO" },
  { id: "near", name: "NEAR Protocol", symbol: "NEAR", type: "crypto", estPrice: 4.8, badgeLabel: "CRYPTO" },
  { id: "sui", name: "Sui Network", symbol: "SUI", type: "crypto", estPrice: 0.95, badgeLabel: "CRYPTO" },
  { id: "atom", name: "Cosmos", symbol: "ATOM", type: "crypto", estPrice: 5.4, badgeLabel: "CRYPTO" },
  { id: "render", name: "Render Network", symbol: "RENDER", type: "crypto", estPrice: 5.9, badgeLabel: "CRYPTO" },

  // Stocks & ETFs
  { id: "xtb", name: "XTB S.A.", symbol: "XTB", type: "stock_etf", estPrice: 130.33, badgeLabel: "STOCKS" },
  { id: "aapl", name: "Apple Inc.", symbol: "AAPL", type: "stock_etf", estPrice: 224.0, badgeLabel: "STOCKS" },
  { id: "msft", name: "Microsoft Corp.", symbol: "MSFT", type: "stock_etf", estPrice: 445.0, badgeLabel: "STOCKS" },
  { id: "nvda", name: "NVIDIA Corp.", symbol: "NVDA", type: "stock_etf", estPrice: 128.0, badgeLabel: "STOCKS" },
  { id: "tsla", name: "Tesla Inc.", symbol: "TSLA", type: "stock_etf", estPrice: 215.0, badgeLabel: "STOCKS" },
  { id: "amzn", name: "Amazon.com Inc.", symbol: "AMZN", type: "stock_etf", estPrice: 186.0, badgeLabel: "STOCKS" },
  { id: "googl", name: "Alphabet Inc.", symbol: "GOOGL", type: "stock_etf", estPrice: 165.0, badgeLabel: "STOCKS" },
  { id: "meta", name: "Meta Platforms", symbol: "META", type: "stock_etf", estPrice: 520.0, badgeLabel: "STOCKS" },
  { id: "amd", name: "Advanced Micro Devices", symbol: "AMD", type: "stock_etf", estPrice: 142.0, badgeLabel: "STOCKS" },
  { id: "nflx", name: "Netflix Inc.", symbol: "NFLX", type: "stock_etf", estPrice: 660.0, badgeLabel: "STOCKS" },
  { id: "spy", name: "SPDR S&P 500 ETF Trust", symbol: "SPY", type: "stock_etf", estPrice: 545.0, badgeLabel: "ETF" },
  { id: "qqq", name: "Invesco QQQ Trust ETF", symbol: "QQQ", type: "stock_etf", estPrice: 475.0, badgeLabel: "ETF" },
  { id: "vwce", name: "Vanguard All-World ETF", symbol: "VWCE.DE", type: "stock_etf", estPrice: 121.0, badgeLabel: "ETF" },
  { id: "sxr8", name: "iShares S&P 500 ETF", symbol: "SXR8.DE", type: "stock_etf", estPrice: 525.0, badgeLabel: "ETF" },

  // Commodities
  { id: "xau", name: "Gold Spot", symbol: "XAU", type: "commodity", estPrice: 2450.0, badgeLabel: "COMMODITY" },
  { id: "xag", name: "Silver Spot", symbol: "XAG", type: "commodity", estPrice: 28.5, badgeLabel: "COMMODITY" },
  { id: "wti", name: "Crude Oil WTI", symbol: "WTI", type: "commodity", estPrice: 78.0, badgeLabel: "COMMODITY" },
];

const ASSET_TYPE_CONFIG: Record<string, { label: string; icon: any; color: string; bg: string }> = {
  stock_etf: { label: "STOCKS & ETFS", icon: TrendingUp, color: "text-blue-500", bg: "bg-blue-500/10 border-blue-500/20" },
  crypto: { label: "CRYPTO", icon: Coins, color: "text-amber-500", bg: "bg-amber-500/10 border-amber-500/20" },
  commodity: { label: "COMMODITIES", icon: Layers, color: "text-purple-500", bg: "bg-purple-500/10 border-purple-500/20" },
  other: { label: "CUSTOM ASSETS", icon: Landmark, color: "text-gray-400", bg: "bg-gray-500/10 border-gray-500/20" },
};

function format2Decimals(num: number): string {
  if (isNaN(num)) return "0.00";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatSmartPrice(num: number): string {
  if (isNaN(num) || num === 0) return "0.00";
  const abs = Math.abs(num);
  if (abs < 0.0001) {
    return num.toLocaleString("en-US", {
      minimumFractionDigits: 6,
      maximumFractionDigits: 8,
    });
  }
  if (abs < 0.01) {
    return num.toLocaleString("en-US", {
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    });
  }
  if (abs < 1) {
    return num.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    });
  }
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatSmartQuantity(num: number): string {
  if (isNaN(num)) return "0";
  if (Number.isInteger(num)) return num.toLocaleString("en-US");
  return num.toLocaleString("en-US", {
    maximumFractionDigits: 8,
  });
}

function getRawPriceString(num: number): string {
  if (isNaN(num) || num === 0) return "";
  if (num < 0.01) {
    return num.toFixed(8).replace(/\.?0+$/, "");
  }
  return num.toFixed(2);
}

const PRELOADED_ICONS: Record<string, string> = {
  // Top Cryptocurrencies (SpotHQ SVG CDN)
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
  ICP: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/icp.svg",
  TRX: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/trx.svg",
  XMR: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/xmr.svg",
  XLM: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/xlm.svg",
  BCH: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/bch.svg",
  ETC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/etc.svg",
  FIL: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/fil.svg",
  ALGO: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/algo.svg",
  VET: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/vet.svg",
  AAVE: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/aave.svg",
  MKR: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/mkr.svg",
  CRV: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/crv.svg",
  GRT: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/grt.svg",
  USDT: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/usdt.svg",
  USDC: "https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/usdc.svg",

  // Stocks & ETFs Logos (High Resolution Parqet Financial CDN)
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

// Eagerly pre-warm browser memory cache on module load for 0ms instant rendering
if (typeof window !== "undefined") {
  Object.values(PRELOADED_ICONS).forEach((url) => {
    const img = new Image();
    img.src = url;
  });
}

function AssetLogo({ symbol, assetType, name, customIconUrl, className }: { symbol?: string | null; assetType: string; name: string; customIconUrl?: string; className?: string }) {
  const [imgError, setImgError] = useState(false);

  const cleanSym = (symbol || "").toUpperCase().trim();
  const config = ASSET_TYPE_CONFIG[assetType] || ASSET_TYPE_CONFIG.other;

  const imageUrl = useMemo(() => {
    if (customIconUrl && !imgError) return customIconUrl;
    if (!cleanSym || imgError) return null;
    if (PRELOADED_ICONS[cleanSym]) return PRELOADED_ICONS[cleanSym];
    if (assetType === "crypto") {
      return `https://raw.githubusercontent.com/spothq/cryptocurrency-icons/master/svg/color/${cleanSym.toLowerCase()}.svg`;
    }
    if (assetType === "stock_etf") {
      return `https://assets.parqet.com/logos/symbol/${cleanSym}?format=png`;
    }
    return null;
  }, [cleanSym, assetType, imgError, customIconUrl]);

  if (imageUrl && !imgError) {
    return (
      <div className={cn("h-10 w-10 rounded-xl border border-border/80 bg-secondary/30 flex items-center justify-center shrink-0 p-1 overflow-hidden relative shadow-xs", className)}>
        <img
          src={imageUrl}
          alt={name}
          loading="eager"
          fetchPriority="high"
          className="h-full w-full object-contain rounded-lg"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div className={cn("h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 font-mono text-[11px] font-bold uppercase tracking-tighter", config.bg, config.color, className)}>
      {cleanSym ? cleanSym.slice(0, 3) : name.slice(0, 2).toUpperCase()}
    </div>
  );
}

const ASSET_LINE_COLORS = [
  "#ffffff", // White / primary
  "#10b981", // Emerald
  "#3b82f6", // Blue
  "#f59e0b", // Amber
  "#a855f7", // Purple
  "#ec4899", // Pink
  "#06b6d4", // Cyan
  "#84cc16", // Lime
];

function CustomPortfolioTooltip({ 
  active, 
  payload, 
  label, 
  formatCurrency, 
  selectedChartMode, 
  assets, 
  isDismissed, 
  coordinate, 
  viewBox 
}: any) {
  if (isDismissed || !active || !payload || !payload.length) {
    return null;
  }
  const data = payload[0].payload;
  const isCompareMode = selectedChartMode === "compare";
  const hasIntradayRange = typeof data.maxValuation === "number" && typeof data.minValuation === "number" && data.maxValuation > data.minValuation;

  // Dynamically move to the opposite/better side:
  // If dot is on the right half (x > width / 2), dock card on the LEFT.
  // If dot is on the left half (x <= width / 2), dock card on the RIGHT.
  const chartWidth = viewBox?.width || 360;
  const isRightHalf = coordinate?.x != null ? coordinate.x > chartWidth / 2 : false;

  // Format tooltip header date/time (include day of the week and date if hovering intraday time points)
  let displayLabel = label;
  if (data?.date && (typeof label === "string" && (label.includes(":") || label.toLowerCase() === "now" || data.timestamp))) {
    const d = new Date(data.timestamp || data.date);
    if (!isNaN(d.getTime())) {
      const dayStr = d.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "short" }).replace(/Sept/g, "Sep");
      const localTimeStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      displayLabel = `${dayStr.toUpperCase()} · ${localTimeStr}`;
    }
  }

  if (isCompareMode) {
    return (
      <div className="relative w-full h-full pointer-events-none">
        <motion.div
          layout
          initial={{ opacity: 0, scale: 0.94, y: -4 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: -4 }}
          transition={{
            layout: { type: "spring", stiffness: 320, damping: 28, mass: 0.65 },
            opacity: { duration: 0.15 },
            scale: { duration: 0.15 },
          }}
          className={cn(
            "absolute top-2.5 z-50 pointer-events-none select-none",
            isRightHalf ? "left-2.5 sm:left-3.5" : "right-2.5 sm:right-3.5",
            "w-[150px] sm:w-[170px] bg-card/85 backdrop-blur-xl border border-border/80 ledger-border shadow-[0_12px_32px_rgba(0,0,0,0.5)] p-2.5 font-mono text-[8.5px] sm:text-[9px] space-y-1.5 overflow-hidden"
          )}
        >
          <div className="absolute inset-0 bg-gradient-to-b from-white/[0.03] to-transparent pointer-events-none" />
          <p className="font-bold border-b border-border/70 pb-1 uppercase tracking-wider text-muted-foreground relative z-10">{displayLabel} - HOLDINGS</p>
          <div className="space-y-1 relative z-10">
            {assets.map((a: any, idx: number) => {
              const val = data[`asset_${a.id}`];
              if (val == null) return null;
              const color = ASSET_LINE_COLORS[idx % ASSET_LINE_COLORS.length];
              return (
                <div key={a.id} className="flex items-center justify-between gap-2 text-[8.5px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="h-2 w-2 rounded-xs shrink-0" style={{ backgroundColor: color }} />
                    <span className="font-bold uppercase text-foreground truncate">{a.symbol?.toUpperCase() || a.asset_name}</span>
                  </div>
                  <span className="font-mono font-bold text-foreground shrink-0">{formatCurrency(val)}</span>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    );
  }

  const mainVal = formatCurrency(data.closingValuation ?? data.actualValuation ?? data.valuation);

  // Vertical card layout: clean vertical stack, floaty spring animation, never overlaps the selected day
  return (
    <div className="relative w-full h-full pointer-events-none">
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.94, y: -4 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: -4 }}
        transition={{
          layout: { type: "spring", stiffness: 320, damping: 28, mass: 0.65 },
          opacity: { duration: 0.15 },
          scale: { duration: 0.15 },
        }}
        className={cn(
          "absolute top-2.5 z-50 pointer-events-none select-none",
          isRightHalf ? "left-2.5 sm:left-3.5" : "right-2.5 sm:right-3.5",
          "w-[140px] sm:w-[155px] bg-card/85 backdrop-blur-xl border border-border/80 ledger-border shadow-[0_12px_32px_rgba(0,0,0,0.5)] p-2.5 font-mono text-[8px] sm:text-[8.5px] space-y-1.5 sm:space-y-2 overflow-hidden"
        )}
      >
        <div className="absolute inset-0 bg-gradient-to-b from-white/[0.03] to-transparent pointer-events-none" />

        {/* Header: Date + Valuation */}
        <div className="border-b border-border/70 pb-1 space-y-0.5 relative z-10">
          <div className="text-[7.5px] sm:text-[8px] uppercase tracking-wider text-muted-foreground font-semibold truncate">
            {displayLabel}
          </div>
          <div className="text-xs sm:text-sm font-bold text-foreground font-mono tracking-tight">
            {mainVal}
          </div>
        </div>

        {/* Intraday Range (High & Low) */}
        {hasIntradayRange && (
          <div className="border-b border-border/40 pb-1 space-y-0.5 text-[7.5px] sm:text-[8px] relative z-10">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground uppercase">High:</span>
              <span className="text-emerald-500 font-semibold">{formatCurrency(data.maxValuation)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground uppercase">Low:</span>
              <span className="text-rose-500 font-semibold">{formatCurrency(data.minValuation)}</span>
            </div>
          </div>
        )}

        {/* Day Return */}
        {data.dayReturn != null && (
          <div className="border-b border-border/40 pb-1 space-y-0.5 relative z-10">
            <div className="text-muted-foreground text-[7.5px] uppercase tracking-wider">Day Return</div>
            <div className={cn("font-bold font-mono text-[8.5px] sm:text-[9px]", data.dayReturn >= 0 ? "text-emerald-500" : "text-rose-500")}>
              {data.dayReturn >= 0 ? "+" : ""}{formatCurrency(data.dayReturn)}
              {data.dayReturnPct != null && !isNaN(data.dayReturnPct) && (
                <span className="text-[7.5px] font-normal ml-0.5">
                  ({data.dayReturnPct >= 0 ? "+" : ""}{data.dayReturnPct.toFixed(1)}%)
                </span>
              )}
            </div>
          </div>
        )}

        {/* Total Return */}
        {data.gainLoss != null && (
          <div className="border-b border-border/40 pb-1 space-y-0.5 relative z-10">
            <div className="text-muted-foreground text-[7.5px] uppercase tracking-wider">Total Return</div>
            <div className={cn("font-bold font-mono text-[8.5px] sm:text-[9px]", data.gainLoss >= 0 ? "text-emerald-500" : "text-rose-500")}>
              {data.gainLoss >= 0 ? "+" : ""}{formatCurrency(data.gainLoss)}
              {data.invested > 0 && (
                <span className="text-[7.5px] font-normal ml-0.5">
                  ({data.gainLoss >= 0 ? "+" : ""}{((data.gainLoss / data.invested) * 100).toFixed(1)}%)
                </span>
              )}
            </div>
          </div>
        )}

        {/* Invested Cost Basis */}
        {data.invested > 0 && (
          <div className="flex items-center justify-between text-[7.5px] sm:text-[8px] text-muted-foreground/80 pt-0.5 relative z-10">
            <span className="uppercase">Cost:</span>
            <span className="font-mono font-medium text-foreground/80">{formatCurrency(data.invested)}</span>
          </div>
        )}
      </motion.div>
    </div>
  );
}

function SyncStatusBadge({
  isSyncing,
  isAdmin,
  onSync,
  className,
}: {
  isSyncing: boolean;
  isAdmin: boolean;
  onSync: () => void;
  className?: string;
}) {
  const [countdown, setCountdown] = useState("01:00");

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const secs = now.getSeconds();
      const diffSecs = 60 - secs;
      const remMins = diffSecs === 60 ? 1 : 0;
      const remSecs = diffSecs === 60 ? 0 : diffSecs;
      setCountdown(`${String(remMins).padStart(2, "0")}:${String(remSecs).padStart(2, "0")}`);
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, []);

  if (isAdmin) {
    return (
      <button
        onClick={onSync}
        disabled={isSyncing}
        className={cn("flex items-center gap-1.5 text-foreground/80 font-bold hover:text-foreground transition-colors cursor-pointer select-none group", className)}
        title="Admin Quote Refresh"
      >
        <span className={cn("h-1.5 w-1.5 rounded-full bg-emerald-500", isSyncing ? "animate-ping" : "animate-pulse")} />
        <RefreshCw className={cn("h-3 w-3 text-muted-foreground group-hover:text-foreground transition-all", isSyncing && "animate-spin text-emerald-500")} />
        <span suppressHydrationWarning>SYNC: {isSyncing ? "UPDATING..." : countdown}</span>
      </button>
    );
  }

  return (
    <div className={cn("flex items-center gap-1.5 text-foreground/80 font-bold select-none", className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
      <Clock className="h-3 w-3 text-muted-foreground" />
      <span suppressHydrationWarning>SYNC: {isSyncing ? "UPDATING..." : countdown}</span>
    </div>
  );
}

interface PortfolioViewProps {
  cycles?: Cycle[];
  currentCycleId?: string;
  initialAssets?: PortfolioAsset[];
  initialSnapshots?: PortfolioSnapshot[];
  initialLiquidBalance?: number;
  expenses?: any[];
  injectedStartBalance?: number;
}

export function PortfolioView({
  cycles = [],
  currentCycleId,
  initialAssets = [],
  initialSnapshots = [],
  initialLiquidBalance = 0,
  expenses = [],
  injectedStartBalance = 0,
}: PortfolioViewProps) {
  const router = useRouter();
  const { formatCurrency, currencySymbol, currency, isPro, isAdmin, isLoading, chartCurve, user } = useSystem();

  const [isPending, startTransition] = useTransition();
  const [selectedCycleId, setSelectedCycleId] = useState<string>(currentCycleId || cycles[0]?.id || "");

  useEffect(() => {
    if (currentCycleId) {
      setSelectedCycleId(currentCycleId);
    }
  }, [currentCycleId]);

  const currentCycle = cycles.find((c) => c.id === selectedCycleId) || cycles[0];
  const currentIndex = cycles.findIndex((c) => c.id === (currentCycle?.id || ""));

  const handleCycleSelect = (newCycleId: string) => {
    setSelectedCycleId(newCycleId);
    if (typeof window !== "undefined") {
      window.history.replaceState(null, '', `/portfolio?cycleId=${newCycleId}`);
    }
  };

  const navigateCycle = (direction: "prev" | "next") => {
    const nextIndex = direction === "prev" ? currentIndex + 1 : currentIndex - 1;
    if (cycles[nextIndex]) {
      handleCycleSelect(cycles[nextIndex].id);
    }
  };

  const [assets, setAssets] = useState<PortfolioAsset[]>(initialAssets);
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>(() => 
    (initialSnapshots || []).filter((s) => {
      const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
      const inv = Number(s.invested_capital) || 0;
      return val > 0 || inv > 0;
    })
  );
  const [liquidBalance, setLiquidBalance] = useState<number>(initialLiquidBalance);

  useEffect(() => {
    if (initialAssets) {
      setAssets(initialAssets);
    }
  }, [initialAssets]);

  useEffect(() => {
    if (initialSnapshots) {
      setSnapshots(
        initialSnapshots.filter((s) => {
          const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
          const inv = Number(s.invested_capital) || 0;
          return val > 0 || inv > 0;
        })
      );
    }
  }, [initialSnapshots]);

  useEffect(() => {
    if (typeof initialLiquidBalance === "number") {
      setLiquidBalance(initialLiquidBalance);
    }
  }, [initialLiquidBalance]);

  const [selectedTimeframe, setSelectedTimeframe] = useState<"1d" | "1w" | "1y" | "cycle">("cycle");
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");
  const [expandedAssetId, setExpandedAssetId] = useState<string | null>(null);

  const [sortMode, setSortMode] = useState<"valuation_desc" | "valuation_asc" | "pnl_desc" | "pnl_asc" | "cost_desc" | "name_asc">("valuation_desc");
  const [isSortOpen, setIsSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  const [holdingsView, setHoldingsView] = useState<"broker" | "compact">("broker");

  useEffect(() => {
    try {
      const savedView = localStorage.getItem("leger_portfolio_holdings_view");
      if (savedView === "broker" || savedView === "compact") {
        setHoldingsView(savedView);
      }
      const savedSort = localStorage.getItem("leger_portfolio_sort_mode");
      if (
        savedSort &&
        ["valuation_desc", "valuation_asc", "pnl_desc", "pnl_asc", "cost_desc", "name_asc"].includes(savedSort)
      ) {
        setSortMode(savedSort as any);
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleClickOutsideToolbar = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setIsSortOpen(false);
      }
    };
    if (isSortOpen) {
      document.addEventListener("mousedown", handleClickOutsideToolbar);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutsideToolbar);
    };
  }, [isSortOpen]);

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [isTooltipDismissed, setIsTooltipDismissed] = useState(false);

  const [yZoomMultiplier, setYZoomMultiplier] = useState<number>(1.0);
  const [isYDragging, setIsYDragging] = useState<boolean>(false);
  const yDragRef = useRef<{ startY: number; startZoom: number; isDragging: boolean } | null>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);

  const handleYAxisPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsTooltipDismissed(true);
    setIsYDragging(true);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    yDragRef.current = {
      startY: e.clientY,
      startZoom: yZoomMultiplier,
      isDragging: true,
    };
  };

  const handleYAxisPointerMove = (e: React.PointerEvent) => {
    if (!yDragRef.current || !yDragRef.current.isDragging) return;
    const deltaY = yDragRef.current.startY - e.clientY;
    // Step in clean 10% increments (0.10) per ~25px of drag
    const stepIncrements = Math.round(deltaY / 25) * 0.1;
    const steppedZoom = Math.min(2.0, Math.max(0.3, Math.round((yDragRef.current.startZoom + stepIncrements) * 10) / 10));
    setYZoomMultiplier(parseFloat(steppedZoom.toFixed(2)));
  };

  const handleYAxisWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const step = e.deltaY < 0 ? 0.1 : -0.1;
    setYZoomMultiplier((prev) => {
      const next = Math.min(2.0, Math.max(0.3, Math.round((prev + step) * 10) / 10));
      return parseFloat(next.toFixed(2));
    });
  };

  const handleYAxisPointerUp = (e: React.PointerEvent) => {
    if (yDragRef.current) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
      yDragRef.current = null;
      setIsYDragging(false);
    }
  };

  const handleYAxisDoubleClick = () => {
    setYZoomMultiplier(1.0);
    toast.success("Vertical scale reset to auto");
  };

  useEffect(() => {
    const handlePointerDownOutsideChart = (e: MouseEvent | TouchEvent) => {
      if (chartContainerRef.current && !chartContainerRef.current.contains(e.target as Node)) {
        setIsTooltipDismissed(true);
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutsideChart);
    document.addEventListener("touchstart", handlePointerDownOutsideChart, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutsideChart);
      document.removeEventListener("touchstart", handlePointerDownOutsideChart);
    };
  }, []);

  const filteredAssets = useMemo(() => {
    let list = assets.filter((a) => {
      if (activeTab !== "all" && a.asset_type !== activeTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (a.asset_name || "").toLowerCase().includes(q);
        const matchesSymbol = (a.symbol || "").toLowerCase().includes(q);
        const matchesInst = (a.institution || "").toLowerCase().includes(q);
        if (!matchesName && !matchesSymbol && !matchesInst) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const qtyA = Number(a.quantity || 0);
      const buyPA = Number(a.buy_price || 0);
      const currPA = Number(a.current_price || buyPA);
      const valA = qtyA * currPA;
      const invA = qtyA * buyPA;
      const pnlA = valA - invA;
      const pnlPctA = invA > 0 ? (pnlA / invA) * 100 : 0;

      const qtyB = Number(b.quantity || 0);
      const buyPB = Number(b.buy_price || 0);
      const currPB = Number(b.current_price || buyPB);
      const valB = qtyB * currPB;
      const invB = qtyB * buyPB;
      const pnlB = valB - invB;
      const pnlPctB = invB > 0 ? (pnlB / invB) * 100 : 0;

      switch (sortMode) {
        case "valuation_desc":
          return valB - valA;
        case "valuation_asc":
          return valA - valB;
        case "pnl_desc":
          return pnlPctB - pnlPctA;
        case "pnl_asc":
          return pnlPctA - pnlPctB;
        case "cost_desc":
          return invB - invA;
        case "name_asc":
          return (a.asset_name || "").localeCompare(b.asset_name || "");
        default:
          return valB - valA;
      }
    });
  }, [assets, activeTab, searchQuery, sortMode]);

  const searchParams = useSearchParams();
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  useEffect(() => {
    if (searchParams?.get("action") === "add") {
      setIsAddModalOpen(true);
    }
  }, [searchParams]);
  const [editingAsset, setEditingAsset] = useState<PortfolioAsset | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [presetSearch, setPresetSearch] = useState("");
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [apiSearchResults, setApiSearchResults] = useState<SearchAssetResult[]>([]);
  const [isSearchingApi, setIsSearchingApi] = useState(false);
  const [fetchingPriceForSymbol, setFetchingPriceForSymbol] = useState<string | null>(null);

  // Manual Invested Capital Override State
  const [customInvestedCapital, setCustomInvestedCapital] = useState<number | null>(null);
  const [isInvestedDrawerOpen, setIsInvestedDrawerOpen] = useState(false);
  const [investedInputStr, setInvestedInputStr] = useState("");
  const investedDragControls = useDragControls();

  // Load custom invested capital from localStorage
  useEffect(() => {
    try {
      const storageKey = user?.id ? `leger_portfolio_custom_invested_${user.id}` : "leger_portfolio_custom_invested";
      const saved = localStorage.getItem(storageKey);
      if (saved !== null && saved !== "") {
        const parsed = parseFloat(saved);
        if (!isNaN(parsed) && parsed >= 0) {
          setCustomInvestedCapital(parsed);
        }
      }
    } catch (e) {
      console.error("Failed to load custom invested capital:", e);
    }
  }, [user?.id]);

  const handleSaveCustomInvested = (val: number | null) => {
    try {
      const storageKey = user?.id ? `leger_portfolio_custom_invested_${user.id}` : "leger_portfolio_custom_invested";
      if (val === null || isNaN(val) || val < 0) {
        localStorage.removeItem(storageKey);
        setCustomInvestedCapital(null);
        toast.success("Invested capital reset to auto-calculated cost basis.");
      } else {
        localStorage.setItem(storageKey, val.toString());
        setCustomInvestedCapital(val);
        toast.success(`Invested capital manually set to ${formatCurrency(val)}`);
      }
      setIsInvestedDrawerOpen(false);
    } catch (e) {
      console.error("Failed to save custom invested capital:", e);
      toast.error("Failed to save custom invested capital.");
    }
  };

  // 500ms debounced live multi-asset search querying Yahoo Finance & CoinGecko
  useEffect(() => {
    const q = presetSearch.trim();
    if (q.length < 2) {
      setApiSearchResults([]);
      setIsSearchingApi(false);
      return;
    }

    setIsSearchingApi(true);
    const handler = setTimeout(async () => {
      try {
        const res = await fetch(`/api/portfolio/search?q=${encodeURIComponent(q)}`);
        if (res.ok) {
          const data = await res.json();
          setApiSearchResults(data.results || []);
        } else {
          setApiSearchResults([]);
        }
      } catch (err) {
        console.error("API asset search failed:", err);
        setApiSearchResults([]);
      } finally {
        setIsSearchingApi(false);
      }
    }, 500);

    return () => clearTimeout(handler);
  }, [presetSearch]);

  const [formData, setFormData] = useState({
    asset_name: "",
    symbol: "",
    asset_type: "stock_etf",
    quantity: "",
    buy_price: "",
    current_price: "",
    institution: "",
    notes: "",
  });
  const [selectedQuoteMeta, setSelectedQuoteMeta] = useState<{
    nativePrice?: number;
    nativeCurrency?: string;
    fxRate?: number;
    fxChange24h?: number;
  } | null>(null);
  const sheetDragControls = useDragControls();
  const [priceInputMode, setPriceInputMode] = useState<"unit" | "total">("unit");
  const [totalSpentInput, setTotalSpentInput] = useState<string>("");
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);

  const [isSyncing, setIsSyncing] = useState(false);
  const isSyncingRef = useRef(false);
  const [presetLivePrices, setPresetLivePrices] = useState<Record<string, number>>({});

  const fetchPresetLivePrices = useCallback(async () => {
    try {
      if (typeof window !== "undefined") {
        try {
          const cachedPrices = sessionStorage.getItem("leger_cache_market_prices");
          if (cachedPrices) setPresetLivePrices(JSON.parse(cachedPrices));
        } catch {}
      }
      const res = await fetch("/api/portfolio/market-data");
      if (res.ok) {
        const data = await res.json();
        if (data.prices) {
          const mapped: Record<string, number> = {};
          Object.entries(data.prices).forEach(([sym, p]: [string, any]) => {
            if (p && typeof p.price === "number") {
              mapped[sym.toUpperCase()] = p.price;
            }
          });
          setPresetLivePrices((prev) => {
            const updated = { ...prev, ...mapped };
            if (typeof window !== "undefined") {
              try {
                sessionStorage.setItem("leger_cache_market_prices", JSON.stringify(updated));
              } catch {}
            }
            return updated;
          });
        }
      }
    } catch (err) {
      console.warn("Failed to fetch preset live prices:", err);
    }
  }, []);

  const fetchPortfolioData = useCallback(async () => {
    try {
      const [assetsRes, snapshotsRes] = await Promise.all([
        fetch("/api/portfolio/assets"),
        fetch("/api/portfolio/snapshots"),
      ]);

      if (assetsRes.ok) {
        const data = await assetsRes.json();
        const freshAssets = data.assets || [];
        setAssets(freshAssets);
        if (typeof data.liquidBalance === "number" && data.liquidBalance > 0) {
          setLiquidBalance(data.liquidBalance);
        }
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem("leger_cache_portfolio_assets", JSON.stringify(freshAssets));
          } catch {}
        }
      }

      if (snapshotsRes.ok) {
        const data = await snapshotsRes.json();
        const rawSnapshots = data.snapshots || [];
        const freshSnapshots = rawSnapshots.filter((s: any) => {
          const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
          const inv = Number(s.invested_capital) || 0;
          return val > 0 || inv > 0;
        });
        setSnapshots(freshSnapshots);
        if (typeof window !== "undefined") {
          try {
            sessionStorage.setItem("leger_cache_portfolio_snapshots", JSON.stringify(freshSnapshots));
          } catch {}
        }
      }
    } catch (err) {
      console.error("Failed to load portfolio data:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const [intradayData, setIntradayData] = useState<any[] | null>(null);
  const [intradayLoading, setIntradayLoading] = useState<boolean>(false);

  const fetchIntradayData = useCallback(async () => {
    try {
      setIntradayLoading(true);
      const res = await fetch("/api/portfolio/intraday");
      if (res.ok) {
        const data = await res.json();
        if (data.intradayTicks && Array.isArray(data.intradayTicks) && data.intradayTicks.length > 0) {
          setIntradayData(data.intradayTicks);
        }
      }
    } catch (err) {
      console.warn("Failed to load intraday ticks:", err);
    } finally {
      setIntradayLoading(false);
    }
  }, []);

  const selectedTimeframeRef = useRef(selectedTimeframe);
  useEffect(() => {
    selectedTimeframeRef.current = selectedTimeframe;
  }, [selectedTimeframe]);

  const syncLiveMarketPrices = useCallback(async (force = false, showToast = false) => {
    if (isSyncingRef.current && !force) return;
    isSyncingRef.current = true;
    setIsSyncing(true);

    if (showToast) {
      toast.info("Fetching live market prices...");
    }

    try {
      const res = await fetch("/api/portfolio/market-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.prices && typeof data.prices === "object" && Object.keys(data.prices).length > 0) {
          setAssets((prev) =>
            prev.map((a) => {
              const p = data.prices[a.id];
              if (p && typeof p.price === "number") {
                return {
                  ...a,
                  current_price: p.price,
                  metadata: {
                    ...(a.metadata || {}),
                    change24h: p.change24h,
                    native_price: p.nativePrice ?? a.metadata?.native_price,
                    native_currency: p.nativeCurrency ?? a.metadata?.native_currency,
                    fx_rate: p.fxRate ?? a.metadata?.fx_rate,
                    fx_change_24h: p.fxChange24h ?? a.metadata?.fx_change_24h,
                  },
                };
              }
              return a;
            })
          );
        }
        if (showToast) {
          toast.success(`Market quotes updated (${data.updatedCount || 0} positions synced).`);
        }
        // Non-blocking refresh of snapshots in background
        fetchPortfolioData();
        if (selectedTimeframeRef.current === "1d") {
          fetchIntradayData();
        }
      } else if (res.status === 429) {
        const errData = await res.json();
        if (showToast) {
          toast.warning(errData.error || "Rate limit reached. Please wait 30s.");
        }
      }
    } catch (err) {
      console.warn("Live market sync failed:", err);
      if (showToast) {
        toast.error("Failed to sync live market quotes.");
      }
    } finally {
      setIsSyncing(false);
      isSyncingRef.current = false;
    }
  }, [fetchPortfolioData, fetchIntradayData]);

  useEffect(() => {
    setMounted(true);
    // Background sync on initial mount
    syncLiveMarketPrices(false);
    fetchIntradayData();

    setIsMobile(window.innerWidth < 768);
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", handleResize);

    // Sync every 60 seconds in the background without causing 1-second UI re-renders
    const syncInterval = setInterval(() => {
      syncLiveMarketPrices(false);
    }, 60000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncLiveMarketPrices(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(syncInterval);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [syncLiveMarketPrices]);

  // Lazy fetch preset live prices only when user opens the Add Position modal
  useEffect(() => {
    if (isAddModalOpen) {
      fetchPresetLivePrices();
    }
  }, [isAddModalOpen, fetchPresetLivePrices]);

  // Eagerly fetch intraday candles when user switches to 1D timeframe
  useEffect(() => {
    if (selectedTimeframe === "1d" && !intradayData) {
      fetchIntradayData();
    }
  }, [selectedTimeframe, intradayData, fetchIntradayData]);

  // Supabase Realtime: Dynamically update UI without refresh whenever portfolio_assets or snapshots change
  useEffect(() => {
    let debounceTimer: NodeJS.Timeout | null = null;
    const triggerDebouncedFetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchPortfolioData();
      }, 1000);
    };

    const channel = supabase
      .channel("portfolio_live_db_sync")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "portfolio_assets",
        },
        () => {
          triggerDebouncedFetch();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "portfolio_snapshots",
        },
        () => {
          triggerDebouncedFetch();
        }
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [fetchPortfolioData]);

  useEffect(() => {
    if (isAddModalOpen) {
      const orig = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = orig;
      };
    }
  }, [isAddModalOpen]);

  const handleOpenAddModal = () => {
    setEditingAsset(null);
    setSelectedPresetId(null);
    setIsCustomMode(false);
    setPresetSearch("");
    setApiSearchResults([]);
    setPriceInputMode("unit");
    setTotalSpentInput("");
    setFormData({
      asset_name: "",
      symbol: "",
      asset_type: "stock_etf",
      quantity: "",
      buy_price: "",
      current_price: "",
      institution: "",
      notes: "",
    });
    setIsAddModalOpen(true);
  };

  const handleSelectPresetCard = (preset: PopularAssetPreset) => {
    setSelectedPresetId(preset.id);
    setIsCustomMode(false);
    const livePrice = presetLivePrices[preset.symbol.toUpperCase()] || preset.estPrice;
    const estPriceStr = getRawPriceString(livePrice);
    setFormData((prev) => ({
      ...prev,
      asset_name: preset.name,
      symbol: preset.symbol,
      asset_type: preset.type,
      quantity: preset.symbol === "SHIB" ? "1000000" : "1",
      buy_price: estPriceStr,
      current_price: estPriceStr,
    }));
  };

  const handleSelectApiSearchResult = async (item: SearchAssetResult) => {
    setSelectedPresetId(item.id);
    setIsCustomMode(false);

    // Set basic metadata immediately
    setFormData((prev) => ({
      ...prev,
      asset_name: item.name,
      symbol: item.symbol,
      asset_type: item.type,
      quantity: item.symbol === "SHIB" ? "1000000" : "1",
      buy_price: "",
      current_price: "",
    }));

    // Auto-fetch real live quote normalized to active profile currency
    if (item.symbol) {
      setFetchingPriceForSymbol(item.symbol);
      try {
        const targetCurr = currencySymbol === "$" ? "USD" : "EUR";
        const res = await fetch(`/api/portfolio/market-data?symbols=${encodeURIComponent(item.symbol)}&currency=${encodeURIComponent(targetCurr)}`);
        if (res.ok) {
          const data = await res.json();
          const priceInfo = data.prices?.[item.symbol.toUpperCase()];
          if (priceInfo && typeof priceInfo.price === "number" && priceInfo.price > 0) {
            const pStr = getRawPriceString(priceInfo.price);
            setFormData((prev) => ({
              ...prev,
              buy_price: prev.buy_price || pStr,
              current_price: pStr,
            }));
          }
        }
      } catch (e) {
        console.warn("Live quote quick-fill failed:", e);
      } finally {
        setFetchingPriceForSymbol(null);
      }
    }
  };

  const handleSelectCustomMode = () => {
    setIsCustomMode(true);
    setSelectedPresetId("custom");
    setFormData({
      asset_name: "",
      symbol: "",
      asset_type: "stock_etf",
      quantity: "1",
      buy_price: "",
      current_price: "",
      institution: "",
      notes: "",
    });
  };

  const handleStepQuantity = (delta: number) => {
    const cleanQtyStr = formData.quantity.replace(/,/g, "");
    const current = parseFloat(cleanQtyStr) || 0;
    const next = Math.max(0, current + delta);
    const valStr = Number.isInteger(next) ? next.toString() : next.toFixed(2);
    setFormData((prev) => ({ ...prev, quantity: valStr }));
  };

  const handleOpenEditModal = (asset: PortfolioAsset) => {
    setEditingAsset(asset);
    setIsCustomMode(true);
    setPriceInputMode("unit");
    const totalSpent = (Number(asset.quantity || 0) * Number(asset.buy_price || 0));
    setTotalSpentInput(totalSpent > 0 ? totalSpent.toFixed(2) : "");
    setFormData({
      asset_name: asset.asset_name,
      symbol: asset.symbol || "",
      asset_type: asset.asset_type,
      quantity: asset.quantity.toString(),
      buy_price: getRawPriceString(asset.buy_price),
      current_price: getRawPriceString(asset.current_price),
      institution: asset.institution || "",
      notes: asset.notes || "",
    });
    setIsAddModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.asset_name.trim()) {
      toast.error("Please select an asset from popular picks or enter a custom asset name.");
      return;
    }
    const qty = parseFloat(formData.quantity.replace(/,/g, ""));
    const buyP = parseFloat(formData.buy_price.replace(/,/g, ""));
    const currP = formData.current_price ? parseFloat(formData.current_price.replace(/,/g, "")) : buyP;

    if (isNaN(qty) || qty <= 0) {
      toast.error("Quantity must be greater than zero.");
      return;
    }
    if (isNaN(buyP) || buyP < 0) {
      toast.error("Please enter a valid buy price.");
      return;
    }

    try {
      setFormSubmitting(true);
      const payload = {
        asset_name: formData.asset_name.trim(),
        symbol: formData.symbol ? formData.symbol.trim().toUpperCase() : null,
        asset_type: formData.asset_type,
        quantity: qty,
        buy_price: buyP,
        current_price: isNaN(currP) ? buyP : currP,
        institution: formData.institution ? formData.institution.trim() : null,
        notes: formData.notes ? formData.notes.trim() : null,
      };

      if (editingAsset) {
        const res = await fetch("/api/portfolio/assets", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingAsset.id, ...payload }),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Failed to update asset.");
        }
        const data = await res.json();
        toast.success("Position updated.");
        setAssets((prev) => prev.map((a) => (a.id === editingAsset.id ? data.asset : a)));
      } else {
        const res = await fetch("/api/portfolio/assets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Failed to add asset.");
        }
        const data = await res.json();
        toast.success("Position recorded in portfolio.");
        setAssets((prev) => [data.asset, ...prev]);
      }

      setIsAddModalOpen(false);
      setEditingAsset(null);
      fetch("/api/portfolio/snapshots", { method: "POST" });
    } catch (err: any) {
      toast.error(err.message || "Failed to save asset.");
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteAsset = async (id: string) => {
    try {
      setDeletingId(id);
      // Optimistic instant state update
      setAssets((prev) => prev.filter((a) => a.id !== id));
      if (selectedChartMode === id) {
        setSelectedChartMode("all");
      }
      setDeleteConfirmOpen(false);
      setDeleteTargetId(null);

      const res = await fetch(`/api/portfolio/assets?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || "Failed to delete asset.");
        fetchPortfolioData();
        return;
      }
      toast.success("Asset removed.");
      fetch("/api/portfolio/snapshots", { method: "POST" });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete asset.");
      fetchPortfolioData();
    } finally {
      setDeletingId(null);
    }
  };

  const metrics = useMemo(() => {
    let totalInvested = 0;
    let totalValuation = 0;

    const breakdown: Record<string, number> = {
      stock_etf: 0,
      crypto: 0,
      cash_equivalent: 0,
      commodity: 0,
      other: 0,
    };

    let fallback24hChange = 0;

    assets.forEach((asset) => {
      const qty = Number(asset.quantity || 0);
      const buy = Number(asset.buy_price || 0);
      const curr = Number(asset.current_price || buy);

      const invested = qty * buy;
      const valuation = qty * curr;

      totalInvested += invested;
      totalValuation += valuation;

      const change24hPct = Number(asset.metadata?.change24h || 0);
      if (change24hPct !== 0) {
        const prevPrice = curr / (1 + change24hPct / 100);
        fallback24hChange += valuation - qty * prevPrice;
      }

      const type = asset.asset_type || "other";
      breakdown[type] = (breakdown[type] || 0) + valuation;
    });

    const yesterdayD = new Date();
    yesterdayD.setDate(yesterdayD.getDate() - 1);
    const yesterdayStr = yesterdayD.toISOString().split("T")[0];
    const yesterdaySnap = (snapshots || []).find((s) => s.snapshot_date?.split("T")[0] === yesterdayStr);

    let total24hChange = 0;
    if (yesterdaySnap && !isNaN(Number(yesterdaySnap.closing_valuation)) && Number(yesterdaySnap.closing_valuation) > 0) {
      const yesterdayClose = Number(yesterdaySnap.closing_valuation);
      total24hChange = parseFloat((totalValuation - yesterdayClose).toFixed(2));
    } else {
      total24hChange = parseFloat(fallback24hChange.toFixed(2));
    }

    const prevBase = totalValuation - total24hChange;
    const total24hChangePct =
      totalValuation > 0 && prevBase > 0
        ? (total24hChange / prevBase) * 100
        : 0;

    const calculatedInvested = totalInvested;
    const effectiveInvested = customInvestedCapital !== null ? customInvestedCapital : calculatedInvested;
    const isManualInvested = customInvestedCapital !== null;

    const totalPnL = totalValuation - effectiveInvested;
    const totalPnLPercent = effectiveInvested > 0 ? (totalPnL / effectiveInvested) * 100 : 0;
    const totalNetWorth = liquidBalance + totalValuation;

    const isCurrentCycle = !currentCycle || currentIndex === 0;

    return {
      totalInvested: effectiveInvested,
      calculatedInvested,
      isManualInvested,
      totalValuation,
      totalPnL,
      totalPnLPercent,
      totalNetWorth,
      total24hChange,
      total24hChangePct,
      displayNetWorth: totalNetWorth,
      displayValuation: totalValuation,
      displayChange: total24hChange,
      displayChangePct: total24hChangePct,
      isCurrentCycle,
      breakdown,
    };
  }, [assets, liquidBalance, currentCycle, currentIndex, snapshots, customInvestedCapital]);



  const [selectedChartMode, setSelectedChartMode] = useState<string>("all");
  const [isSelectorOpen, setIsSelectorOpen] = useState<boolean>(false);
  const selectorRef = useRef<HTMLDivElement>(null);
  const [viewMode, setViewMode] = useState<"graph" | "calendar" | "all-time">("graph");
  const chartSectionRef = useRef<HTMLElement>(null);

  // Reset vertical zoom when timeframe, viewMode, cycle, or chart mode changes
  useEffect(() => {
    setYZoomMultiplier(1.0);
  }, [selectedTimeframe, viewMode, selectedCycleId, selectedChartMode]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (selectorRef.current && !selectorRef.current.contains(event.target as Node)) {
        setIsSelectorOpen(false);
      }
    };
    if (isSelectorOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isSelectorOpen]);

  const currentModeLabel = useMemo(() => {
    if (selectedChartMode === "all") return "TOTAL PORTFOLIO VALUATION";
    if (selectedChartMode === "compare") return "MULTI-ASSET COMPARISON (ALL)";
    if (selectedChartMode === "stock_etf") return "STOCKS & ETFS";
    if (selectedChartMode === "crypto") return "CRYPTO";
    if (selectedChartMode === "commodity") return "COMMODITIES";
    const found = assets.find((a) => a.id === selectedChartMode);
    if (found) {
      return found.symbol ? `${found.symbol.toUpperCase()} - ${found.asset_name}` : found.asset_name;
    }
    return "TOTAL PORTFOLIO VALUATION";
  }, [selectedChartMode, assets]);

  const handleSelectAssetChart = (mode: string) => {
    setSelectedChartMode(mode);
    if (chartSectionRef.current) {
      chartSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Chart Data memo: exact day-by-day trajectory reflecting asset purchase dates + future dashed separation
  const chartData = useMemo(() => {
    const formatChartDate = (dateStr: string) => {
      if (!dateStr) return "";
      const parts = dateStr.split("T")[0].split("-").map(Number);
      if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return `${String(parts[2]).padStart(2, "0")} ${months[parts[1] - 1]}`;
      }
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }).replace(/Sept/g, "Sep");
    };

    // Determine earliest active acquisition / snapshot date
    let earliestActiveDate: string | null = null;
    (snapshots || []).forEach((s) => {
      if (s.snapshot_date && (Number(s.invested_capital) > 0 || Number(s.closing_valuation) > 0 || Number(s.min_valuation) > 0)) {
        const dStr = s.snapshot_date.split("T")[0];
        if (!earliestActiveDate || dStr < earliestActiveDate) {
          earliestActiveDate = dStr;
        }
      }
    });

    (assets || []).forEach((a) => {
      if (a.created_at) {
        const dStr = a.created_at.split("T")[0];
        if (!earliestActiveDate || dStr < earliestActiveDate) {
          earliestActiveDate = dStr;
        }
      }
    });

    // If no assets or snapshots exist, return empty chartData
    if (!earliestActiveDate && assets.length === 0) {
      return [];
    }

    // Strictly parse calendar dates in UTC to avoid time-of-day / timezone skew
    const parseCalendarDateUtc = (dInput: string | Date): { utcMs: number; dateStr: string } => {
      if (dInput instanceof Date) {
        const y = dInput.getFullYear();
        const m = dInput.getMonth();
        const d = dInput.getDate();
        const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        return { utcMs: Date.UTC(y, m, d), dateStr };
      }
      const raw = dInput.split("T")[0].split("-").map(Number);
      if (raw.length === 3 && !isNaN(raw[0]) && !isNaN(raw[1]) && !isNaN(raw[2])) {
        const y = raw[0];
        const m = raw[1] - 1;
        const d = raw[2];
        const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        return { utcMs: Date.UTC(y, m, d), dateStr };
      }
      const parsed = new Date(dInput);
      const y = parsed.getFullYear();
      const m = parsed.getMonth();
      const d = parsed.getDate();
      const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      return { utcMs: Date.UTC(y, m, d), dateStr };
    };

    const now = new Date();
    const todayInfo = parseCalendarDateUtc(now);
    const todayStr = todayInfo.dateStr;
    const todayUtc = todayInfo.utcMs;

    const cycleStartInfo = currentCycle 
      ? parseCalendarDateUtc(currentCycle.startDate) 
      : { utcMs: todayUtc - 29 * 86400000, dateStr: "" };

    const cycleEndInfo = currentCycle && currentCycle.endDate
      ? parseCalendarDateUtc(currentCycle.endDate)
      : { utcMs: cycleStartInfo.utcMs + 30 * 86400000, dateStr: "" };

    let startUtc = cycleStartInfo.utcMs;
    if (earliestActiveDate) {
      const activeInfo = parseCalendarDateUtc(earliestActiveDate);
      if (activeInfo.utcMs > cycleStartInfo.utcMs && activeInfo.utcMs <= cycleEndInfo.utcMs) {
        startUtc = activeInfo.utcMs;
      }
    }

    // End date is strictly today (present), or cycleEndInfo.utcMs if viewing a past completed cycle
    const endUtc = cycleEndInfo.utcMs < todayUtc ? cycleEndInfo.utcMs : todayUtc;
    const diffDays = Math.max(0, Math.round((endUtc - startUtc) / 86400000));
    const cycleDaysCount = diffDays + 1;

    const snapMap = new Map<string, PortfolioSnapshot>();
    (snapshots || []).forEach((s) => {
      if (s.snapshot_date) {
        snapMap.set(s.snapshot_date.split("T")[0], s);
      }
    });

    if (selectedChartMode === "compare") {
      const totalTodayVal = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0),
        0
      );

      return Array.from({ length: cycleDaysCount }).map((_, i) => {
        const currentUtc = startUtc + i * 86400000;
        const d = new Date(currentUtc);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, "0");
        const day = String(d.getUTCDate()).padStart(2, "0");
        const dateStr = `${y}-${m}-${day}`;
        const dateLabel = formatChartDate(dateStr);

        const isPast = dateStr < todayStr;
        const isToday = dateStr === todayStr;
        const recordedSnap = snapMap.get(dateStr);
        const snapRatio = recordedSnap?.closing_valuation && totalTodayVal > 0 
          ? Number(recordedSnap.closing_valuation) / totalTodayVal 
          : 1;

        const perAsset: Record<string, number | null> = {};
        for (const a of assets) {
          const key = `asset_${a.id}`;
          const qty = Number(a.quantity) || 0;
          const buyPrice = Number(a.buy_price) || Number(a.current_price) || 0;
          const currPrice = Number(a.current_price) || buyPrice;
          const assetAcqDate = a.created_at ? a.created_at.split("T")[0] : (earliestActiveDate || "2026-08-17");

          if (dateStr < assetAcqDate) {
            perAsset[key] = null;
          } else if (dateStr === assetAcqDate) {
            perAsset[key] = parseFloat((qty * buyPrice).toFixed(2));
          } else if (isToday) {
            perAsset[key] = parseFloat((qty * currPrice).toFixed(2));
          } else if (isPast) {
            if (recordedSnap?.closing_valuation) {
              perAsset[key] = parseFloat((qty * currPrice * snapRatio).toFixed(2));
            } else {
              const change24h = Number(a.metadata?.change24h || 0);
              const prev = change24h !== 0 ? currPrice / (1 + change24h / 100) : buyPrice;
              perAsset[key] = parseFloat((qty * prev).toFixed(2));
            }
          } else {
            perAsset[key] = null;
          }
        }

        return {
          date: dateStr,
          dateLabel,
          valuation: 0,
          actualValuation: null,
          minValuation: null,
          maxValuation: null,
          closingValuation: null,
          projectionValuation: null,
          invested: 0,
          gainLoss: 0,
          dayReturn: null,
          dayReturnPct: null,
          ...perAsset,
        };
      });
    } else if (selectedChartMode === "all") {
      const dayAssetValuation = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0),
        0
      );
      const dayAssetInvested = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.buy_price) || 0),
        0
      );
      const dayValuation = parseFloat(dayAssetValuation.toFixed(2));
      const dayInvested = parseFloat(dayAssetInvested.toFixed(2));
      const dayGainLoss = parseFloat((dayAssetValuation - dayAssetInvested).toFixed(2));

      let firstSnap: any = null;
      (snapshots || []).forEach((s: any) => {
        if (s.snapshot_date && (Number(s.closing_valuation) > 0 || Number(s.invested_capital) > 0)) {
          if (!firstSnap || s.snapshot_date < firstSnap.snapshot_date) {
            firstSnap = s;
          }
        }
      });
      const initialClose = firstSnap ? Number(firstSnap.closing_valuation) || Number(firstSnap.invested_capital) || 0 : dayAssetInvested;
      const initialInvested = firstSnap ? Number(firstSnap.invested_capital) || initialClose : dayAssetInvested;

      let lastKnownClose = initialClose;
      let lastKnownMin = initialClose;
      let lastKnownMax = initialClose;
      let lastKnownInvested = initialInvested;

      const rawPoints = Array.from({ length: cycleDaysCount }).map((_, i) => {
        const currentUtc = startUtc + i * 86400000;
        const d = new Date(currentUtc);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, "0");
        const day = String(d.getUTCDate()).padStart(2, "0");
        const dateStr = `${y}-${m}-${day}`;
        const dateLabel = formatChartDate(dateStr);

        const isPast = dateStr < todayStr;
        const isToday = dateStr === todayStr;

        let dayCloseVal = lastKnownClose;
        let dayMinVal = lastKnownMin;
        let dayMaxVal = lastKnownMax;
        let dayInv = lastKnownInvested;

        if (isToday) {
          dayCloseVal = dayValuation;
          dayMinVal = dayValuation;
          dayMaxVal = dayValuation;
          dayInv = dayAssetInvested;
          lastKnownClose = dayValuation;
          lastKnownMin = dayValuation;
          lastKnownMax = dayValuation;
          lastKnownInvested = dayAssetInvested;
        } else if (isPast) {
          const recordedSnap = snapMap.get(dateStr);
          if (recordedSnap) {
            const snapClose = Number(recordedSnap.closing_valuation);
            const snapMin = Number(recordedSnap.min_valuation);
            const snapMax = Number(recordedSnap.max_valuation);
            const snapInv = Number(recordedSnap.invested_capital);
            if (!isNaN(snapClose) && snapClose > 0) {
              dayCloseVal = snapClose;
              dayMinVal = !isNaN(snapMin) && snapMin > 0 ? snapMin : snapClose;
              dayMaxVal = !isNaN(snapMax) && snapMax > 0 ? snapMax : snapClose;
              dayInv = !isNaN(snapInv) && snapInv > 0 ? snapInv : lastKnownInvested;
              lastKnownClose = dayCloseVal;
              lastKnownMin = dayMinVal;
              lastKnownMax = dayMaxVal;
              lastKnownInvested = dayInv;
            } else {
              dayCloseVal = lastKnownClose;
              dayMinVal = lastKnownMin;
              dayMaxVal = lastKnownMax;
              dayInv = lastKnownInvested;
            }
          } else {
            dayCloseVal = lastKnownClose;
            dayMinVal = lastKnownMin;
            dayMaxVal = lastKnownMax;
            dayInv = lastKnownInvested;
          }
        }

        return {
          date: dateStr,
          dateLabel,
          dayCloseVal,
          dayMinVal,
          dayMaxVal,
          dayInvested: dayInv,
          dayGainLoss: parseFloat((dayCloseVal - dayInv).toFixed(2)),
          isPast,
          isToday,
        };
      });

      return rawPoints.map((pt, i) => {
        let dayReturn: number | null = null;
        let dayReturnPct: number | null = null;

        if (i === 0) {
          const prevUtc = startUtc - 86400000;
          const prevD = new Date(prevUtc);
          const py = prevD.getUTCFullYear();
          const pm = String(prevD.getUTCMonth() + 1).padStart(2, "0");
          const pday = String(prevD.getUTCDate()).padStart(2, "0");
          const prevDateStr = `${py}-${pm}-${pday}`;
          const prevSnap = snapMap.get(prevDateStr);
          if (prevSnap && !isNaN(Number(prevSnap.closing_valuation)) && Number(prevSnap.closing_valuation) > 0) {
            const prevClose = Number(prevSnap.closing_valuation);
            dayReturn = parseFloat((pt.dayCloseVal - prevClose).toFixed(2));
            dayReturnPct = prevClose > 0 ? parseFloat((((pt.dayCloseVal - prevClose) / prevClose) * 100).toFixed(2)) : 0;
          } else {
            dayReturn = 0;
            dayReturnPct = 0;
          }
        } else {
          const prevClose = rawPoints[i - 1].dayCloseVal;
          dayReturn = parseFloat((pt.dayCloseVal - prevClose).toFixed(2));
          dayReturnPct = prevClose > 0 ? parseFloat((((pt.dayCloseVal - prevClose) / prevClose) * 100).toFixed(2)) : 0;
        }

        return {
          date: pt.date,
          dateLabel: pt.dateLabel,
          valuation: pt.dayCloseVal,
          actualValuation: pt.dayCloseVal,
          minValuation: pt.dayMinVal,
          maxValuation: pt.dayMaxVal,
          closingValuation: pt.dayCloseVal,
          projectionValuation: null,
          invested: pt.dayInvested,
          gainLoss: pt.dayGainLoss,
          dayReturn,
          dayReturnPct,
        };
      });
    } else if (["stock_etf", "crypto", "commodity"].includes(selectedChartMode)) {
      const categoryAssets = assets.filter((a) => a.asset_type === selectedChartMode);
      const totalTodayVal = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0),
        0
      );
      const categoryTodayVal = categoryAssets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0),
        0
      );
      const invested = categoryAssets.reduce((sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.buy_price) || 0), 0);

      let lastKnownVal = invested;

      const rawPoints = Array.from({ length: cycleDaysCount }).map((_, i) => {
        const currentUtc = startUtc + i * 86400000;
        const d = new Date(currentUtc);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, "0");
        const day = String(d.getUTCDate()).padStart(2, "0");
        const dateStr = `${y}-${m}-${day}`;
        const dateLabel = formatChartDate(dateStr);

        const isPast = dateStr < todayStr;
        const isToday = dateStr === todayStr;
        const recordedSnap = snapMap.get(dateStr);

        let val = lastKnownVal;

        if (dateStr <= (earliestActiveDate || "2026-08-17")) {
          val = invested;
          lastKnownVal = invested;
        } else if (isToday) {
          val = categoryTodayVal;
          lastKnownVal = categoryTodayVal;
        } else if (isPast) {
          if (recordedSnap?.asset_breakdown?.[selectedChartMode]?.valuation) {
            val = Number(recordedSnap.asset_breakdown[selectedChartMode].valuation);
            lastKnownVal = val;
          } else if (recordedSnap?.closing_valuation && totalTodayVal > 0) {
            val = categoryTodayVal * (Number(recordedSnap.closing_valuation) / totalTodayVal);
            lastKnownVal = val;
          } else {
            val = lastKnownVal;
          }
        }

        const formattedVal = parseFloat(val.toFixed(2));
        const formattedInvested = parseFloat(invested.toFixed(2));

        return {
          date: dateStr,
          dateLabel,
          formattedVal,
          formattedInvested,
          gainLoss: parseFloat((val - invested).toFixed(2)),
          isPast,
          isToday,
        };
      });

      return rawPoints.map((pt, i) => {
        let dayReturn: number | null = null;
        let dayReturnPct: number | null = null;

        if (pt.isPast || pt.isToday) {
          if (i === 0) {
            dayReturn = 0;
            dayReturnPct = 0;
          } else {
            const prevVal = rawPoints[i - 1].formattedVal;
            dayReturn = parseFloat((pt.formattedVal - prevVal).toFixed(2));
            dayReturnPct = prevVal > 0 ? parseFloat((((pt.formattedVal - prevVal) / prevVal) * 100).toFixed(2)) : 0;
          }
        }

        return {
          date: pt.date,
          dateLabel: pt.dateLabel,
          valuation: pt.formattedVal,
          actualValuation: pt.isPast || pt.isToday ? pt.formattedVal : null,
          minValuation: pt.isPast || pt.isToday ? pt.formattedVal : null,
          maxValuation: pt.isPast || pt.isToday ? pt.formattedVal : null,
          closingValuation: pt.isPast || pt.isToday ? pt.formattedVal : null,
          projectionValuation: null,
          invested: pt.formattedInvested,
          gainLoss: pt.gainLoss,
          dayReturn,
          dayReturnPct,
        };
      });
    } else {
      // Individual asset mode
      const targetAsset = assets.find(
        (a) => String(a.id) === String(selectedChartMode) || (a.symbol && a.symbol.toLowerCase() === selectedChartMode.toLowerCase())
      );

      const qty = Number(targetAsset?.quantity) || 0;
      const buyPrice = Number(targetAsset?.buy_price) || Number(targetAsset?.current_price) || 0;
      const currPrice = Number(targetAsset?.current_price) || buyPrice;
      const assetInvested = parseFloat((qty * buyPrice).toFixed(2));
      const assetCurrentVal = parseFloat((qty * currPrice).toFixed(2));
      const assetGainLoss = parseFloat((assetCurrentVal - assetInvested).toFixed(2));

      const change24hPct = Number(targetAsset?.metadata?.change24h || 0);
      const prevPrice = change24hPct !== 0 ? currPrice / (1 + change24hPct / 100) : buyPrice;

      const assetAcquisitionDate = targetAsset?.created_at
        ? targetAsset.created_at.split("T")[0]
        : (earliestActiveDate || "2026-08-17");

      const totalTodayVal = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0),
        0
      );

      let lastKnownVal: number | null = assetInvested;

      const rawPoints = Array.from({ length: cycleDaysCount }).map((_, i) => {
        const currentUtc = startUtc + i * 86400000;
        const d = new Date(currentUtc);
        const y = d.getUTCFullYear();
        const m = String(d.getUTCMonth() + 1).padStart(2, "0");
        const day = String(d.getUTCDate()).padStart(2, "0");
        const dateStr = `${y}-${m}-${day}`;
        const dateLabel = formatChartDate(dateStr);

        const isPast = dateStr < todayStr;
        const isToday = dateStr === todayStr;
        const recordedSnap = snapMap.get(dateStr);
        const snapRatio = recordedSnap?.closing_valuation && totalTodayVal > 0
          ? Number(recordedSnap.closing_valuation) / totalTodayVal
          : 1;

        let val: number | null = lastKnownVal;

        if (dateStr < assetAcquisitionDate) {
          val = null;
        } else if (dateStr === assetAcquisitionDate) {
          val = assetInvested;
          lastKnownVal = assetInvested;
        } else if (isToday) {
          val = assetCurrentVal;
          lastKnownVal = assetCurrentVal;
        } else if (isPast) {
          if (recordedSnap?.closing_valuation) {
            val = parseFloat((assetCurrentVal * snapRatio).toFixed(2));
            lastKnownVal = val;
          } else {
            val = lastKnownVal;
          }
        }

        return {
          date: dateStr,
          dateLabel,
          val,
          assetInvested,
          assetGainLoss,
          isPast,
          isToday,
          assetAcquisitionDate,
        };
      });

      return rawPoints.map((pt, i) => {
        let dayReturn: number | null = null;
        let dayReturnPct: number | null = null;

        if (pt.val != null) {
          if (pt.date === pt.assetAcquisitionDate || i === 0) {
            dayReturn = 0;
            dayReturnPct = 0;
          } else {
            const prevVal = rawPoints[i - 1]?.val;
            if (prevVal != null) {
              dayReturn = parseFloat((pt.val - prevVal).toFixed(2));
              dayReturnPct = prevVal > 0 ? parseFloat((((pt.val - prevVal) / prevVal) * 100).toFixed(2)) : 0;
            } else {
              dayReturn = 0;
              dayReturnPct = 0;
            }
          }
        }

        return {
          date: pt.date,
          dateLabel: pt.dateLabel,
          valuation: pt.val ?? 0,
          actualValuation: pt.val,
          minValuation: pt.val,
          maxValuation: pt.val,
          closingValuation: pt.val,
          projectionValuation: null,
          invested: pt.assetInvested,
          gainLoss: pt.assetGainLoss,
          dayReturn,
          dayReturnPct,
        };
      });
    }
  }, [selectedChartMode, assets, snapshots, currentCycle, expenses, injectedStartBalance, liquidBalance, metrics]);

  // Sync Portfolio metrics and sparkline points to Android native widgets
  useEffect(() => {
    if (!metrics) return;
    const returnSign = metrics.total24hChange >= 0 ? "+" : "-";
    const absChange = Math.abs(metrics.total24hChange).toFixed(2);
    const pct = metrics.total24hChangePct.toFixed(2);
    
    // Extract true 24-hour trajectory points for native Canvas graph widgets
    let graphPoints: number[] = [];
    if (intradayData && intradayData.length > 1) {
      graphPoints = intradayData
        .map((pt: any) => {
          if (pt.valuation !== null && pt.valuation !== undefined) return Number(pt.valuation);
          if (pt.closingValuation !== null && pt.closingValuation !== undefined) return Number(pt.closingValuation);
          if (pt.actualValuation !== null && pt.actualValuation !== undefined) return Number(pt.actualValuation);
          return 0;
        })
        .filter((v: number) => !isNaN(v) && v > 0);
    }

    // Fallback: create high-fidelity 12-point 24H curve from 24h ago to current valuation
    if (!graphPoints || graphPoints.length < 2) {
      const currentVal = metrics.totalValuation || 0;
      const prevVal = currentVal - (metrics.total24hChange || 0);
      const steps = 12;
      const points: number[] = [];
      for (let i = 0; i < steps; i++) {
        const progress = i / (steps - 1);
        const interpolated = prevVal + (currentVal - prevVal) * progress;
        points.push(parseFloat(interpolated.toFixed(2)));
      }
      graphPoints = points;
    }

    syncWidgetData({
      currencySymbol,
      portfolioTotal: metrics.totalValuation,
      portfolioReturn: `${returnSign}${currencySymbol}${absChange} (${returnSign}${pct}%) 24h`,
      portfolioReturnPct: `${returnSign}${pct}% 24h`,
      portfolioAssets: "Stocks · ETFs · Crypto · Cash",
      portfolioGraphPoints: JSON.stringify(graphPoints),
    });
  }, [metrics, currencySymbol, intradayData]);

  // All-Time Chart Data across full history
  const allTimeChartData = useMemo(() => {
    const formatChartDate = (dateStr: string) => {
      if (!dateStr) return "";
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }).replace(/Sept/g, "Sep");
    };

    if (!snapshots || snapshots.length === 0) {
      if (assets.length === 0) return [];
      const todayStr = new Date().toISOString().split("T")[0];
      return [{
        date: todayStr,
        dateLabel: formatChartDate(todayStr),
        valuation: metrics.totalValuation,
        actualValuation: metrics.totalValuation,
        minValuation: metrics.totalValuation,
        maxValuation: metrics.totalValuation,
        closingValuation: metrics.totalValuation,
        projectionValuation: null,
        invested: metrics.totalInvested,
        gainLoss: metrics.totalPnL,
        dayReturn: 0,
        dayReturnPct: 0
      }];
    }

    const sorted = [...snapshots]
      .filter((s) => {
        if (!s || !s.snapshot_date) return false;
        const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
        const inv = Number(s.invested_capital) || 0;
        if (assets.length > 0 && val <= 0 && inv <= 0) return false;
        return val > 0 || inv > 0;
      })
      .sort((a, b) => (a.snapshot_date > b.snapshot_date ? 1 : -1));

    const points = sorted.map((s, idx) => {
      const dStr = s.snapshot_date.split("T")[0];
      const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
      const prevVal = idx > 0 ? Number(sorted[idx - 1].closing_valuation) || Number(sorted[idx - 1].total_net_worth) || val : val;
      const dayReturn = idx > 0 ? parseFloat((val - prevVal).toFixed(2)) : 0;
      const dayReturnPct = prevVal > 0 && idx > 0 ? parseFloat((((val - prevVal) / prevVal) * 100).toFixed(2)) : 0;

      return {
        date: dStr,
        dateLabel: formatChartDate(dStr),
        valuation: val,
        actualValuation: val,
        minValuation: Number(s.min_valuation) || val,
        maxValuation: Number(s.max_valuation) || val,
        closingValuation: val,
        projectionValuation: null,
        invested: Number(s.invested_capital) || 0,
        gainLoss: Number(s.total_gain_loss) || 0,
        dayReturn,
        dayReturnPct
      };
    });

    const todayStr = new Date().toISOString().split("T")[0];
    const lastPoint = points[points.length - 1];
    if (lastPoint && lastPoint.date < todayStr && assets.length > 0) {
      const todayVal = metrics.totalValuation;
      const prevVal = lastPoint.valuation;
      const dayReturn = prevVal != null ? parseFloat((todayVal - prevVal).toFixed(2)) : 0;
      const dayReturnPct = prevVal != null && prevVal > 0 ? parseFloat((((todayVal - prevVal) / prevVal) * 100).toFixed(2)) : 0;
      points.push({
        date: todayStr,
        dateLabel: formatChartDate(todayStr),
        valuation: todayVal,
        actualValuation: todayVal,
        minValuation: todayVal,
        maxValuation: todayVal,
        closingValuation: todayVal,
        projectionValuation: null,
        invested: metrics.totalInvested,
        gainLoss: metrics.totalPnL,
        dayReturn,
        dayReturnPct,
      });
    }

    return points;
  }, [snapshots, assets, metrics]);

  const activeDisplayChartData = useMemo(() => {
    const formatChartDate = (dateStr: string) => {
      if (!dateStr) return "";
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }).replace(/Sept/g, "Sep");
    };

    // Determine earliest active acquisition / snapshot date
    let earliestActiveDate: string | null = null;
    (snapshots || []).forEach((s) => {
      const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
      const inv = Number(s.invested_capital) || 0;
      if (s.snapshot_date && (inv > 0 || val > 0 || Number(s.min_valuation) > 0)) {
        const dStr = s.snapshot_date.split("T")[0];
        if (!earliestActiveDate || dStr < earliestActiveDate) {
          earliestActiveDate = dStr;
        }
      }
    });

    (assets || []).forEach((a) => {
      if (a.created_at) {
        const dStr = a.created_at.split("T")[0];
        if (!earliestActiveDate || dStr < earliestActiveDate) {
          earliestActiveDate = dStr;
        }
      }
    });

    // Helper to generate past N days ending at today with full support for compare, total, category, and asset modes
    const generatePastDaysSlice = (daysCount: number) => {
      const today = new Date();
      const todayStr = today.toISOString().split("T")[0];
      const totalTodayVal = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0),
        0
      );
      const totalInvested = assets.reduce(
        (sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.buy_price) || 0),
        0
      );

      const snapMap = new Map<string, PortfolioSnapshot>();
      (snapshots || []).forEach((s) => {
        const val = Number(s.closing_valuation) || Number(s.total_net_worth) || 0;
        const inv = Number(s.invested_capital) || 0;
        if (s.snapshot_date && (val > 0 || inv > 0)) {
          snapMap.set(s.snapshot_date.split("T")[0], s);
        }
      });

      let firstSnap: any = null;
      (snapshots || []).forEach((s: any) => {
        if (s.snapshot_date && (Number(s.closing_valuation) > 0 || Number(s.invested_capital) > 0)) {
          if (!firstSnap || s.snapshot_date < firstSnap.snapshot_date) {
            firstSnap = s;
          }
        }
      });
      const initialClose = firstSnap ? Number(firstSnap.closing_valuation) || Number(firstSnap.invested_capital) || 0 : totalInvested;
      const initialInvested = firstSnap ? Number(firstSnap.invested_capital) || initialClose : totalInvested;

      let lastKnownTotalClose = initialClose;
      let lastKnownTotalMin = initialClose;
      let lastKnownTotalMax = initialClose;
      let lastKnownInvested = initialInvested;
      let lastKnownCatVal = 0;
      let lastKnownAssetVal: number | null = 0;
      const lastKnownCompareVals: Record<string, number | null> = {};

      const rawPoints: any[] = [];
      for (let i = daysCount - 1; i >= 0; i--) {
        const d = new Date(today);
        d.setDate(d.getDate() - i);
        const dateStr = d.toISOString().split("T")[0];
        // Skip dates before earliest active holding acquisition date
        if (earliestActiveDate && dateStr < earliestActiveDate) {
          continue;
        }
        const dateLabel = formatChartDate(dateStr);
        const isToday = dateStr === todayStr;
        const recordedSnap = snapMap.get(dateStr);
        const snapRatio = recordedSnap?.closing_valuation && totalTodayVal > 0
          ? Number(recordedSnap.closing_valuation) / totalTodayVal
          : 1;

        if (selectedChartMode === "compare") {
          const perAsset: Record<string, number | null> = {};
          assets.forEach((a) => {
            const key = `asset_${a.id}`;
            const qty = Number(a.quantity) || 0;
            const buyPrice = Number(a.buy_price) || Number(a.current_price) || 0;
            const currPrice = Number(a.current_price) || buyPrice;
            const acqDate = a.created_at ? a.created_at.split("T")[0] : "2020-01-01";

            if (dateStr < acqDate) {
              perAsset[key] = null;
              lastKnownCompareVals[key] = null;
            } else if (dateStr === acqDate) {
              const v = parseFloat((qty * buyPrice).toFixed(2));
              perAsset[key] = v;
              lastKnownCompareVals[key] = v;
            } else if (isToday) {
              const v = parseFloat((qty * currPrice).toFixed(2));
              perAsset[key] = v;
              lastKnownCompareVals[key] = v;
            } else if (recordedSnap?.closing_valuation) {
              const v = parseFloat((qty * currPrice * snapRatio).toFixed(2));
              perAsset[key] = v;
              lastKnownCompareVals[key] = v;
            } else {
              perAsset[key] = lastKnownCompareVals[key] ?? parseFloat((qty * currPrice).toFixed(2));
            }
          });

          rawPoints.push({
            date: dateStr,
            dateLabel,
            valuation: 0,
            actualValuation: null,
            minValuation: null,
            maxValuation: null,
            closingValuation: null,
            projectionValuation: null,
            invested: 0,
            gainLoss: 0,
            ...perAsset,
          });
        } else if (["stock_etf", "crypto", "commodity"].includes(selectedChartMode)) {
          const categoryAssets = assets.filter((a) => a.asset_type === selectedChartMode);
          const catInvested = categoryAssets.reduce((sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.buy_price) || 0), 0);
          const catTodayVal = categoryAssets.reduce((sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0), 0);

          let val = lastKnownCatVal;
          if (dateStr <= (earliestActiveDate || "2026-08-17")) {
            val = catInvested;
            lastKnownCatVal = catInvested;
          } else if (isToday) {
            val = catTodayVal;
            lastKnownCatVal = catTodayVal;
          } else if (recordedSnap?.asset_breakdown?.[selectedChartMode]?.valuation) {
            val = Number(recordedSnap.asset_breakdown[selectedChartMode].valuation);
            lastKnownCatVal = val;
          } else if (recordedSnap?.closing_valuation && totalTodayVal > 0) {
            val = catTodayVal * (Number(recordedSnap.closing_valuation) / totalTodayVal);
            lastKnownCatVal = val;
          } else {
            val = lastKnownCatVal || catTodayVal;
          }
          val = parseFloat(val.toFixed(2));

          rawPoints.push({
            date: dateStr,
            dateLabel,
            valuation: val,
            actualValuation: val,
            minValuation: val,
            maxValuation: val,
            closingValuation: val,
            projectionValuation: null,
            invested: parseFloat(catInvested.toFixed(2)),
            gainLoss: parseFloat((val - catInvested).toFixed(2)),
          });
        } else if (selectedChartMode !== "all") {
          // Individual asset mode
          const targetAsset = assets.find(
            (a) => String(a.id) === String(selectedChartMode) || (a.symbol && a.symbol.toLowerCase() === selectedChartMode.toLowerCase())
          );
          const qty = Number(targetAsset?.quantity) || 0;
          const buyPrice = Number(targetAsset?.buy_price) || Number(targetAsset?.current_price) || 0;
          const currPrice = Number(targetAsset?.current_price) || buyPrice;
          const assetInvested = parseFloat((qty * buyPrice).toFixed(2));
          const assetTodayVal = parseFloat((qty * currPrice).toFixed(2));
          const assetAcqDate = targetAsset?.created_at ? targetAsset.created_at.split("T")[0] : (earliestActiveDate || "2026-08-17");

          let val: number | null = lastKnownAssetVal;
          if (dateStr < assetAcqDate) {
            val = null;
            lastKnownAssetVal = null;
          } else if (dateStr === assetAcqDate) {
            val = assetInvested;
            lastKnownAssetVal = assetInvested;
          } else if (isToday) {
            val = assetTodayVal;
            lastKnownAssetVal = assetTodayVal;
          } else if (recordedSnap?.closing_valuation && totalTodayVal > 0) {
            val = parseFloat((assetTodayVal * snapRatio).toFixed(2));
            lastKnownAssetVal = val;
          } else {
            val = lastKnownAssetVal ?? assetTodayVal;
          }

          rawPoints.push({
            date: dateStr,
            dateLabel,
            valuation: val,
            actualValuation: val,
            minValuation: val,
            maxValuation: val,
            closingValuation: val,
            projectionValuation: null,
            invested: assetInvested,
            gainLoss: val != null ? parseFloat((val - assetInvested).toFixed(2)) : 0,
          });
        } else {
          // Total "all" mode
          let dayVal = lastKnownTotalClose;
          let minVal = lastKnownTotalMin;
          let maxVal = lastKnownTotalMax;
          let dayInvested = lastKnownInvested;

          if (isToday) {
            dayVal = totalTodayVal;
            minVal = totalTodayVal;
            maxVal = totalTodayVal;
            dayInvested = totalInvested;
            lastKnownTotalClose = totalTodayVal;
            lastKnownTotalMin = totalTodayVal;
            lastKnownTotalMax = totalTodayVal;
            lastKnownInvested = totalInvested;
          } else if (recordedSnap) {
            const snapClose = Number(recordedSnap.closing_valuation);
            const snapMin = Number(recordedSnap.min_valuation);
            const snapMax = Number(recordedSnap.max_valuation);
            const snapInv = Number(recordedSnap.invested_capital);
            if (!isNaN(snapClose) && snapClose > 0) {
              dayVal = snapClose;
              minVal = !isNaN(snapMin) && snapMin > 0 ? snapMin : snapClose;
              maxVal = !isNaN(snapMax) && snapMax > 0 ? snapMax : snapClose;
              dayInvested = !isNaN(snapInv) && snapInv > 0 ? snapInv : lastKnownInvested;
              lastKnownTotalClose = dayVal;
              lastKnownTotalMin = minVal;
              lastKnownTotalMax = maxVal;
              lastKnownInvested = dayInvested;
            } else {
              dayVal = lastKnownTotalClose;
              minVal = lastKnownTotalMin;
              maxVal = lastKnownTotalMax;
              dayInvested = lastKnownInvested;
            }
          } else {
            dayVal = lastKnownTotalClose;
            minVal = lastKnownTotalMin;
            maxVal = lastKnownTotalMax;
            dayInvested = lastKnownInvested;
          }

          rawPoints.push({
            date: dateStr,
            dateLabel,
            valuation: dayVal,
            actualValuation: dayVal,
            minValuation: minVal,
            maxValuation: maxVal,
            closingValuation: dayVal,
            projectionValuation: null,
            invested: parseFloat(dayInvested.toFixed(2)),
            gainLoss: parseFloat((dayVal - dayInvested).toFixed(2)),
          });
        }
      }

      return rawPoints.map((pt, idx) => {
        let dayReturn: number | null = 0;
        let dayReturnPct: number | null = 0;
        if (idx > 0 && pt.valuation != null) {
          const prev = rawPoints[idx - 1].valuation;
          if (prev != null && prev > 0) {
            dayReturn = parseFloat((pt.valuation - prev).toFixed(2));
            dayReturnPct = parseFloat((((pt.valuation - prev) / prev) * 100).toFixed(2));
          }
        }
        return {
          ...pt,
          dayReturn,
          dayReturnPct,
        };
      });
    };

    // 1. All-time view mode
    if (viewMode === "all-time") {
      return generatePastDaysSlice(365);
    }

    // 2. 1 Year (365 Days)
    if (selectedTimeframe === "1y") {
      return generatePastDaysSlice(365);
    }

    // 3. 1 Week (7 Days ending Today)
    if (selectedTimeframe === "1w") {
      return generatePastDaysSlice(7);
    }

    // Helper to format an intraday slice for the active chart mode with user local timezone
    const formatIntradaySlice = (slice: any[]) => {
      if (!slice || slice.length === 0) return [];
      
      const localizedSlice = slice.map((pt, idx) => {
        let localTime = pt.dateLabel;
        if (pt.timestamp || pt.date) {
          try {
            const d = new Date(pt.timestamp || pt.date);
            if (!isNaN(d.getTime())) {
              const isLast = idx === slice.length - 1;
              localTime = isLast ? "Now" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            }
          } catch {}
        }
        return {
          ...pt,
          dateLabel: localTime || pt.dateLabel,
        };
      });

      if (selectedChartMode === "all" || selectedChartMode === "compare") {
        return localizedSlice;
      }

      if (["stock_etf", "crypto", "commodity"].includes(selectedChartMode)) {
        const categoryAssets = assets.filter((a) => a.asset_type === selectedChartMode);
        const catInvested = categoryAssets.reduce((sum, a) => sum + (Number(a.quantity) || 0) * (Number(a.buy_price) || 0), 0);

        return localizedSlice.map((pt) => {
          let catVal = 0;
          categoryAssets.forEach((a) => {
            const v = pt[`asset_${a.id}`];
            if (typeof v === "number") catVal += v;
          });
          catVal = parseFloat(catVal.toFixed(2));
          return {
            ...pt,
            valuation: catVal,
            actualValuation: catVal,
            minValuation: catVal,
            maxValuation: catVal,
            closingValuation: catVal,
            invested: parseFloat(catInvested.toFixed(2)),
            gainLoss: parseFloat((catVal - catInvested).toFixed(2)),
          };
        });
      }

      // Individual asset mode
      const targetAsset = assets.find(
        (a) => String(a.id) === String(selectedChartMode) || (a.symbol && a.symbol.toLowerCase() === selectedChartMode.toLowerCase())
      );
      const assetKey = targetAsset ? `asset_${targetAsset.id}` : "";
      const assetInvested = targetAsset ? (Number(targetAsset.quantity) || 0) * (Number(targetAsset.buy_price) || 0) : 0;

      return localizedSlice.map((pt) => {
        const aVal = typeof pt[assetKey] === "number" ? pt[assetKey] : pt.valuation;
        return {
          ...pt,
          valuation: aVal,
          actualValuation: aVal,
          minValuation: aVal,
          maxValuation: aVal,
          closingValuation: aVal,
          invested: parseFloat(assetInvested.toFixed(2)),
          gainLoss: parseFloat((aVal - assetInvested).toFixed(2)),
        };
      });
    };

    // 4. 1 Day Intraday (24-Hour Rolling Window ending at Current Time)
    if (selectedTimeframe === "1d") {
      if (intradayData && intradayData.length > 0) {
        return formatIntradaySlice(intradayData);
      }

      const now = Date.now();
      const currentVal = metrics.totalValuation;
      const currentInv = metrics.totalInvested;
      const currentPnL = metrics.totalPnL;
      const minVal = currentVal;
      const maxVal = currentVal;

      const perAsset: Record<string, number | null> = {};
      assets.forEach((a) => {
        perAsset[`asset_${a.id}`] = parseFloat(((Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0)).toFixed(2));
      });

      const fallbackTimestamps = [
        now - 24 * 3600 * 1000,
        now - 18 * 3600 * 1000,
        now - 12 * 3600 * 1000,
        now - 6 * 3600 * 1000,
        now,
      ];

      const fallbackSlice = fallbackTimestamps.map((t, idx) => {
        const d = new Date(t);
        const isLast = idx === fallbackTimestamps.length - 1;
        const timeLabel = isLast ? "Now" : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return {
          timestamp: t,
          date: d.toISOString(),
          dateLabel: timeLabel,
          valuation: currentVal,
          actualValuation: currentVal,
          minValuation: minVal,
          maxValuation: maxVal,
          closingValuation: currentVal,
          projectionValuation: null,
          invested: currentInv,
          gainLoss: currentPnL,
          dayReturn: 0,
          dayReturnPct: 0,
          ...perAsset,
        };
      });
      return formatIntradaySlice(fallbackSlice);
    }

    // Default: cycle
    return chartData;
  }, [selectedTimeframe, viewMode, allTimeChartData, chartData, intradayData, selectedChartMode, metrics, assets, snapshots]);

  // Clean dynamic integer vertical domain with dynamic zoom and increments strictly as multiples of 10 ending in 0 (strictly 5 ticks)
  const { yAxisDomain, yAxisTicks, yAxisTickFormatter } = useMemo(() => {
    const vals: number[] = [];
    if (selectedChartMode === "compare") {
      activeDisplayChartData.forEach((d: any) => {
        assets.forEach((a) => {
          const v = d[`asset_${a.id}`];
          if (v != null && !isNaN(v) && v >= 0) vals.push(Number(v));
        });
      });
    } else {
      activeDisplayChartData.forEach((d: any) => {
        const v = d.actualValuation ?? d.valuation ?? d.closingValuation;
        if (v != null && !isNaN(v) && v > 0) vals.push(Number(v));
      });
    }

    const CLEAN_STEPS = [
      1, 2, 5, 10, 20, 25, 50, 100, 150, 200, 250, 500, 
      1000, 1500, 2000, 2500, 5000, 10000, 25000, 50000, 100000
    ];

    if (vals.length === 0) {
      return {
        yAxisDomain: [0, 40],
        yAxisTicks: [0, 10, 20, 30, 40],
        yAxisTickFormatter: (val: number) => `${currencySymbol}${Math.round(val)}`,
      };
    }

    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);

    if (minVal === maxVal) {
      const base = minVal >= 10 ? Math.round(minVal / 10) * 10 : Math.round(minVal);
      const step = Math.max(1, Math.round(5 / Math.max(0.1, yZoomMultiplier)));
      const low = minVal >= 0 ? Math.max(0, base - 2 * step) : base - 2 * step;
      const ticks = [low, low + step, low + 2 * step, low + 3 * step, low + 4 * step];
      return {
        yAxisDomain: [ticks[0], ticks[4]],
        yAxisTicks: ticks,
        yAxisTickFormatter: (val: number) => `${currencySymbol}${Math.round(val)}`,
      };
    }

    const spread = Math.max(1, maxVal - minVal);
    
    // Baseline (0% zoom / 1.0 multiplier) with generous headroom and footroom
    // We target the data spread to occupy roughly 60-65% of the vertical chart height at 0% zoom
    const targetSpan = spread * 1.55;
    let stepIndex = CLEAN_STEPS.findIndex((s) => s >= targetSpan / 4.0);
    if (stepIndex === -1) stepIndex = CLEAN_STEPS.length - 1;
    let baseStep = CLEAN_STEPS[stepIndex];
    let baseLow = Math.floor((minVal - baseStep * 0.6) / baseStep) * baseStep;
    if (minVal >= 0 && baseLow < 0) {
      baseLow = 0;
    }

    while (baseLow + 4 * baseStep < maxVal + baseStep * 0.4 && stepIndex < CLEAN_STEPS.length - 1) {
      stepIndex++;
      baseStep = CLEAN_STEPS[stepIndex];
      baseLow = Math.floor((minVal - baseStep * 0.6) / baseStep) * baseStep;
      if (minVal >= 0 && baseLow < 0) {
        baseLow = 0;
      }
    }
    if (baseLow + 4 * baseStep < maxVal) {
      baseStep = Math.ceil((maxVal - baseLow) / 4);
    }
    const baseHigh = baseLow + 4 * baseStep;

    let domainLow: number;
    let domainHigh: number;

    if (yZoomMultiplier >= 1.0) {
      // At +100% zoom (2.0 multiplier), minVal is exactly at bottom and maxVal is exactly at top (the limit before overflow)
      const progress = Math.min(1.0, yZoomMultiplier - 1.0);
      domainLow = baseLow + progress * (minVal - baseLow);
      domainHigh = baseHigh - progress * (baseHigh - maxVal);
    } else {
      // Zoom out: expand domain outward from dataset midpoint
      const midVal = (minVal + maxVal) / 2;
      const effectiveSpan = spread / Math.max(0.2, yZoomMultiplier);
      domainLow = Math.max(0, midVal - effectiveSpan / 2);
      domainHigh = domainLow + effectiveSpan;
    }

    // Generate 5 evenly spaced whole-integer ticks across the active domain
    const domainStep = (domainHigh - domainLow) / 4;
    const ticks = [
      Math.round(domainLow),
      Math.round(domainLow + domainStep),
      Math.round(domainLow + 2 * domainStep),
      Math.round(domainLow + 3 * domainStep),
      Math.round(domainHigh),
    ];

    return {
      yAxisDomain: [domainLow, domainHigh],
      yAxisTicks: ticks,
      yAxisTickFormatter: (val: number) => `${currencySymbol}${Math.round(val)}`,
    };
  }, [activeDisplayChartData, currencySymbol, selectedChartMode, assets, yZoomMultiplier]);

  const isChartEmpty = useMemo(() => {
    if (assets.length === 0 && (!snapshots || snapshots.length === 0)) return true;
    if (selectedChartMode === "compare") {
      return assets.length === 0;
    }
    return activeDisplayChartData.every(
      (d) => d.actualValuation == null && d.valuation == null
    );
  }, [activeDisplayChartData, assets, snapshots, selectedChartMode]);

  const intradaySessionDate = useMemo(() => {
    if (selectedTimeframe !== "1d" || !activeDisplayChartData || activeDisplayChartData.length === 0) return null;
    const sample = activeDisplayChartData[0]?.date || activeDisplayChartData[activeDisplayChartData.length - 1]?.date;
    if (!sample) return null;
    const d = new Date(sample);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" }).replace(/Sept/g, "Sep").toUpperCase();
  }, [selectedTimeframe, activeDisplayChartData]);

  const portfolioXAxisTicks = useMemo(() => {
    if (!activeDisplayChartData || activeDisplayChartData.length === 0) return [];
    const n = activeDisplayChartData.length;
    if (n <= 4) {
      const labels = activeDisplayChartData.map((d: any) => d.dateLabel).filter(Boolean);
      return Array.from(new Set(labels));
    }

    // Always include first day (index 0) and last day (index n - 1)
    // Plus 2-3 evenly spaced intermediate ticks
    const numMiddle = isMobile ? 2 : 3;
    const step = (n - 1) / (numMiddle + 1);

    const tickIndices = [0];
    for (let k = 1; k <= numMiddle; k++) {
      const idx = Math.round(k * step);
      if (idx > 0 && idx < n - 1 && !tickIndices.includes(idx)) {
        tickIndices.push(idx);
      }
    }
    tickIndices.push(n - 1);

    const labels = tickIndices
      .map((idx: number) => activeDisplayChartData[idx]?.dateLabel)
      .filter(Boolean);

    return Array.from(new Set(labels));
  }, [activeDisplayChartData, isMobile]);

  // Chart Ruler Tool State: Double-tap & hold / drag to measure price & percentage delta
  const [rulerState, setRulerState] = useState<{
    isActive: boolean;
    isDragging: boolean;
    dragTarget: "start" | "end" | null;
    startIndex: number | null;
    endIndex: number | null;
  }>({
    isActive: false,
    isDragging: false,
    dragTarget: null,
    startIndex: null,
    endIndex: null,
  });

  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pointerStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRafRef = useRef<number | null>(null);
  const dragPendingIndicesRef = useRef<{ start: number; end: number } | null>(null);

  // Helper to map clientX coordinate to data index using pure mathematical interpolation
  const getIndexFromClientX = useCallback((clientX: number) => {
    if (!chartContainerRef.current || !activeDisplayChartData || activeDisplayChartData.length === 0) return null;
    const rect = chartContainerRef.current.getBoundingClientRect();
    const relX = clientX - rect.left;
    const left = 40;
    const right = rect.width - 10;
    const plotWidth = Math.max(1, right - left);
    const progress = Math.max(0, Math.min(1, (relX - left) / plotWidth));
    const count = activeDisplayChartData.length;
    if (count <= 1) return 0;
    return Math.round(progress * (count - 1));
  }, [activeDisplayChartData]);

  // Helper to get exact (x, y) coordinates for any data index with 0 DOM layout queries
  const getPointCoordinates = useCallback((index: number) => {
    if (!chartContainerRef.current || !activeDisplayChartData || index < 0 || index >= activeDisplayChartData.length) {
      return null;
    }
    const rect = chartContainerRef.current.getBoundingClientRect();
    const left = 40;
    const right = rect.width - 10;
    const top = 12;
    const bottom = rect.height - 24;

    const plotWidth = Math.max(1, right - left);
    const plotHeight = Math.max(1, bottom - top);
    const count = activeDisplayChartData.length;

    const x = count <= 1 ? left + plotWidth / 2 : left + (index / (count - 1)) * plotWidth;

    const pt = activeDisplayChartData[index];
    const val = pt ? (pt.actualValuation ?? pt.valuation ?? pt.closingValuation ?? yAxisDomain[0]) : yAxisDomain[0];
    const [yMin, yMax] = yAxisDomain;
    const ySpan = Math.max(0.001, yMax - yMin);
    const yProgress = Math.max(0, Math.min(1, (val - yMin) / ySpan));
    const y = bottom - yProgress * plotHeight;

    return { x, y, val, date: pt?.date, dateLabel: pt?.dateLabel, payload: pt };
  }, [activeDisplayChartData, yAxisDomain]);

  // Reset ruler when timeframe, cycle, view mode, or chart mode changes
  useEffect(() => {
    setRulerState({
      isActive: false,
      isDragging: false,
      dragTarget: null,
      startIndex: null,
      endIndex: null,
    });
  }, [selectedTimeframe, selectedCycleId, selectedChartMode, viewMode]);

  // Dismiss ruler handler
  const handleDismissRuler = useCallback(() => {
    setRulerState({
      isActive: false,
      isDragging: false,
      dragTarget: null,
      startIndex: null,
      endIndex: null,
    });
  }, []);

  // Helper to find 3 hours ahead or backward index in 1D intraday mode
  const getIntraday3HourSpan = useCallback((fromIndex: number) => {
    const dataLen = activeDisplayChartData.length;
    if (dataLen < 2) return { startIdx: 0, endIdx: Math.max(0, dataLen - 1) };

    const fromPt = activeDisplayChartData[fromIndex];
    const fromTime = fromPt?.timestamp ? Number(fromPt.timestamp) : (fromPt?.date ? new Date(fromPt.date).getTime() : 0);

    if (fromTime > 0) {
      const lastPt = activeDisplayChartData[dataLen - 1];
      const lastTime = lastPt?.timestamp ? Number(lastPt.timestamp) : (lastPt?.date ? new Date(lastPt.date).getTime() : 0);

      // If clicked point is within 45 mins of the very end of chart, measure 3 hours backwards
      if (lastTime > 0 && lastTime - fromTime < 45 * 60 * 1000) {
        const targetBefore = fromTime - 3 * 60 * 60 * 1000;
        let bestStart = 0;
        let minDiff = Infinity;
        for (let k = 0; k < fromIndex; k++) {
          const ptK = activeDisplayChartData[k];
          const tK = ptK?.timestamp ? Number(ptK.timestamp) : (ptK?.date ? new Date(ptK.date).getTime() : 0);
          if (tK > 0) {
            const diff = Math.abs(tK - targetBefore);
            if (diff < minDiff) {
              minDiff = diff;
              bestStart = k;
            }
          }
        }
        return { startIdx: bestStart, endIdx: fromIndex };
      }

      // Default: measure 3 hours ahead from clicked point
      const targetAhead = fromTime + 3 * 60 * 60 * 1000;
      let bestEnd = dataLen - 1;
      let minDiff = Infinity;
      for (let k = fromIndex + 1; k < dataLen; k++) {
        const ptK = activeDisplayChartData[k];
        const tK = ptK?.timestamp ? Number(ptK.timestamp) : (ptK?.date ? new Date(ptK.date).getTime() : 0);
        if (tK > 0) {
          const diff = Math.abs(tK - targetAhead);
          if (diff < minDiff) {
            minDiff = diff;
            bestEnd = k;
          }
        }
      }
      return { startIdx: fromIndex, endIdx: bestEnd };
    }

    // Fallback: 36 intervals (5 mins each = 180 mins / 3 hours)
    if (fromIndex + 36 < dataLen) {
      return { startIdx: fromIndex, endIdx: fromIndex + 36 };
    }
    return { startIdx: Math.max(0, fromIndex - 36), endIdx: fromIndex };
  }, [activeDisplayChartData]);

  // Toggle ruler button handler
  const handleToggleRuler = useCallback(() => {
    if (rulerState.isActive) {
      handleDismissRuler();
    } else {
      if (!activeDisplayChartData || activeDisplayChartData.length === 0) return;
      setIsTooltipDismissed(true);
      const lastIdx = activeDisplayChartData.length - 1;
      let startIdx = Math.max(0, Math.floor(lastIdx * 0.3));
      let endIdx = lastIdx;

      if (selectedTimeframe === "1d") {
        const span = getIntraday3HourSpan(lastIdx);
        startIdx = span.startIdx;
        endIdx = span.endIdx;
      }

      setRulerState({
        isActive: true,
        isDragging: false,
        dragTarget: null,
        startIndex: startIdx,
        endIndex: endIdx,
      });
      toast.info("Ruler active: double-tap on chart to measure +3 hours, drag handles to adjust", { id: "ruler-active", duration: 3000 });
    }
  }, [rulerState.isActive, activeDisplayChartData, handleDismissRuler, selectedTimeframe, getIntraday3HourSpan]);

  // Pointer Down on Chart Container
  const handleChartPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("[data-zoom-strip]")) return;

    // If 2-finger pinch is active, ignore single pointer down
    if (pinchRef.current) return;

    setIsTooltipDismissed(false);
    pointerStartPosRef.current = { x: e.clientX, y: e.clientY };
    const clickedIndex = getIndexFromClientX(e.clientX);
    if (clickedIndex === null) return;

    const now = Date.now();
    const isDoubleTap = now - lastTapRef.current.time < 350 && 
      Math.hypot(e.clientX - lastTapRef.current.x, e.clientY - lastTapRef.current.y) < 35;
    lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };

    // Ruler triggers on double-tap (or click when ruler is active)
    if (isDoubleTap) {
      e.preventDefault();
      setIsTooltipDismissed(true);
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        try { navigator.vibrate(20); } catch {}
      }
      const dataLen = activeDisplayChartData.length;
      let startIdx = clickedIndex;
      let endIdx = clickedIndex;

      if (selectedTimeframe === "1d") {
        const span = getIntraday3HourSpan(clickedIndex);
        startIdx = span.startIdx;
        endIdx = span.endIdx;
      } else if (dataLen >= 2) {
        if (clickedIndex < dataLen - 1) {
          endIdx = clickedIndex + 1;
        } else {
          startIdx = clickedIndex - 1;
          endIdx = clickedIndex;
        }
      }

      setRulerState({
        isActive: true,
        isDragging: true,
        dragTarget: "end",
        startIndex: startIdx,
        endIndex: endIdx,
      });
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    // If ruler is already active and user tapped near start or end point, engage drag on that handle
    if (rulerState.isActive && rulerState.startIndex !== null && rulerState.endIndex !== null) {
      const pStart = getPointCoordinates(rulerState.startIndex);
      const pEnd = getPointCoordinates(rulerState.endIndex);
      const rect = chartContainerRef.current?.getBoundingClientRect();
      if (rect && pStart && pEnd) {
        const relX = e.clientX - rect.left;
        const relY = e.clientY - rect.top;
        const distStart = Math.hypot(relX - pStart.x, relY - pStart.y);
        const distEnd = Math.hypot(relX - pEnd.x, relY - pEnd.y);

        if (distStart < 35) {
          e.preventDefault();
          setIsTooltipDismissed(true);
          setRulerState((prev) => ({ ...prev, isDragging: true, dragTarget: "start" }));
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
          return;
        }
        if (distEnd < 35) {
          e.preventDefault();
          setIsTooltipDismissed(true);
          setRulerState((prev) => ({ ...prev, isDragging: true, dragTarget: "end" }));
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
          return;
        }
      }
    }
  };

  // 2-Finger Touch Pinch Zoom Handlers for Mobile
  const handleChartTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      setIsTooltipDismissed(true);
      if (rulerState.isDragging) {
        setRulerState((prev) => ({ ...prev, isDragging: false }));
      }
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchRef.current = {
        startDist: dist,
        startZoom: yZoomMultiplier,
      };
    }
  };

  const handleChartTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current && pinchRef.current.startDist > 0) {
      if (e.cancelable) {
        e.preventDefault();
      }
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = currentDist / pinchRef.current.startDist;
      const rawZoom = pinchRef.current.startZoom * ratio;
      // Step in clean 10% increments (0.10) between 0.30 and 2.00
      const stepped = Math.min(2.0, Math.max(0.3, Math.round(rawZoom * 10) / 10));
      if (stepped !== yZoomMultiplier) {
        setYZoomMultiplier(parseFloat(stepped.toFixed(2)));
      }
    }
  };

  const handleChartTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  // Pointer Move on Chart Container
  const handleChartPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rulerState.isDragging || !rulerState.isActive) return;

    if (e.cancelable) {
      e.preventDefault();
    }

    const targetIdx = getIndexFromClientX(e.clientX);
    if (targetIdx === null) return;
    const dataLen = activeDisplayChartData.length;
    if (dataLen < 2) return;

    let nextStart = rulerState.startIndex ?? 0;
    let nextEnd = rulerState.endIndex ?? (dataLen - 1);

    if (rulerState.dragTarget === "start") {
      const currentEnd = rulerState.endIndex ?? (dataLen - 1);
      const clampedStart = Math.min(targetIdx, currentEnd - 1);
      nextStart = Math.max(0, clampedStart);
      nextEnd = currentEnd;
    } else {
      const currentStart = rulerState.startIndex ?? 0;
      const clampedEnd = Math.max(targetIdx, currentStart + 1);
      nextEnd = Math.min(dataLen - 1, clampedEnd);
      nextStart = currentStart;
    }

    dragPendingIndicesRef.current = { start: nextStart, end: nextEnd };

    // Throttle rendering using requestAnimationFrame for butter-smooth 60fps interaction
    if (!dragRafRef.current) {
      dragRafRef.current = requestAnimationFrame(() => {
        dragRafRef.current = null;
        if (dragPendingIndicesRef.current) {
          const { start, end } = dragPendingIndicesRef.current;
          setRulerState((prev) => {
            if (prev.startIndex === start && prev.endIndex === end) return prev;
            return { ...prev, startIndex: start, endIndex: end };
          });
        }
      });
    }
  };

  // Pointer Up on Chart Container
  const handleChartPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rulerState.isDragging) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}

      if (dragRafRef.current) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }

      const finalStart = dragPendingIndicesRef.current ? dragPendingIndicesRef.current.start : (rulerState.startIndex ?? 0);
      const finalEnd = dragPendingIndicesRef.current ? dragPendingIndicesRef.current.end : (rulerState.endIndex ?? (activeDisplayChartData.length - 1));
      dragPendingIndicesRef.current = null;

      setRulerState((prev) => ({
        ...prev,
        startIndex: finalStart,
        endIndex: finalEnd,
        isDragging: false,
        dragTarget: null,
      }));
    }
  };

  // Memoized Ruler Computed Metrics
  const rulerMetrics = useMemo(() => {
    if (!rulerState.isActive || rulerState.startIndex === null || rulerState.endIndex === null) {
      return null;
    }
    if (!activeDisplayChartData || activeDisplayChartData.length === 0) return null;

    const startIdx = rulerState.startIndex;
    const endIdx = rulerState.endIndex;

    const pStart = getPointCoordinates(startIdx);
    const pEnd = getPointCoordinates(endIdx);
    if (!pStart || !pEnd) return null;

    const valStart = pStart.val ?? 0;
    const valEnd = pEnd.val ?? 0;

    const deltaVal = valEnd - valStart;
    const deltaPct = valStart > 0 ? (deltaVal / valStart) * 100 : 0;
    const isPositive = deltaVal >= 0;

    // Time difference calculation
    let spanLabel = "";
    if (selectedTimeframe === "1d") {
      const startLbl = pStart.dateLabel || "";
      const endLbl = pEnd.dateLabel || "";
      const tStart = (pStart as any).timestamp ? Number((pStart as any).timestamp) : (pStart.date ? new Date(pStart.date).getTime() : 0);
      const tEnd = (pEnd as any).timestamp ? Number((pEnd as any).timestamp) : (pEnd.date ? new Date(pEnd.date).getTime() : 0);
      let durationStr = "";
      if (tStart > 0 && tEnd > 0) {
        const diffMins = Math.max(1, Math.round(Math.abs(tEnd - tStart) / (60 * 1000)));
        const hours = Math.floor(diffMins / 60);
        const mins = diffMins % 60;
        durationStr = hours > 0 ? (mins > 0 ? `${hours}h ${mins}m` : `${hours}h`) : `${mins}m`;
      }
      spanLabel = durationStr 
        ? `${durationStr} · ${startLbl} → ${endLbl}`
        : startLbl && endLbl && startLbl !== endLbl 
          ? `${startLbl} → ${endLbl}` 
          : "Intraday";
    } else {
      const dStart = new Date(pStart.date);
      const dEnd = new Date(pEnd.date);
      if (!isNaN(dStart.getTime()) && !isNaN(dEnd.getTime())) {
        const diffMs = Math.abs(dEnd.getTime() - dStart.getTime());
        const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
        spanLabel = diffDays === 0 ? "Same Day" : diffDays === 1 ? "1 Day" : `${diffDays} Days`;
      } else {
        const count = Math.abs(endIdx - startIdx) + 1;
        spanLabel = `${count} Points`;
      }
    }

    const minX = Math.min(pStart.x, pEnd.x);
    const maxX = Math.max(pStart.x, pEnd.x);
    const midX = (pStart.x + pEnd.x) / 2;
    const minY = Math.min(pStart.y, pEnd.y);
    const maxY = Math.max(pStart.y, pEnd.y);
    const midY = (pStart.y + pEnd.y) / 2;

    return {
      startIdx,
      endIdx,
      pStart,
      pEnd,
      valStart,
      valEnd,
      deltaVal,
      deltaPct,
      isPositive,
      spanLabel,
      minX,
      maxX,
      midX,
      minY,
      maxY,
      midY,
    };
  }, [rulerState, activeDisplayChartData, getPointCoordinates, selectedTimeframe]);

  // Frozen / committed metrics for the floating card to prevent rapid text spamming during fast dragging
  const [committedCardMetrics, setCommittedCardMetrics] = useState<{
    deltaVal: number;
    deltaPct: number;
    isPositive: boolean;
    spanLabel: string;
    valStart: number;
    valEnd: number;
  } | null>(null);

  useEffect(() => {
    if (!rulerState.isDragging && rulerMetrics) {
      setCommittedCardMetrics({
        deltaVal: rulerMetrics.deltaVal,
        deltaPct: rulerMetrics.deltaPct,
        isPositive: rulerMetrics.isPositive,
        spanLabel: rulerMetrics.spanLabel,
        valStart: rulerMetrics.valStart,
        valEnd: rulerMetrics.valEnd,
      });
    } else if (!rulerState.isActive) {
      setCommittedCardMetrics(null);
    }
  }, [rulerState.isDragging, rulerState.isActive, rulerMetrics]);

  // Filtered Presets
  const filteredPresets = useMemo(() => {
    const q = presetSearch.toLowerCase().trim();
    if (!q) return POPULAR_PRESETS;
    return POPULAR_PRESETS.filter(
      (p) => p.name.toLowerCase().includes(q) || p.symbol.toLowerCase().includes(q)
    );
  }, [presetSearch]);

  if (loading) {
    return <PortfolioLoading />;
  }

  return (
    <>
      <SwipeCycleWrapper
        cycles={cycles}
        currentCycleId={selectedCycleId}
        route="/portfolio"
        onCycleChange={handleCycleSelect}
        disabled={viewMode === "all-time"}
      >
        <div className="mx-auto max-w-[1500px] p-4 md:p-8 space-y-6 md:space-y-8 pb-36 md:pb-8 w-full">
      {/* 1. Header (Matching Subpage Normalization Standard & Skeleton) */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-foreground/10 pb-6 md:pb-8 relative">
        <div className="space-y-3">
          <div className="flex items-center gap-3 text-[9px] md:text-[10px] font-mono tracking-[0.2em] uppercase text-muted-foreground">
            <Briefcase className="h-3.5 w-3.5" />
            <span>{viewMode === "all-time" ? "Global Portfolio History" : "Portfolio Valuation"}</span>
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tighter uppercase leading-none break-words">
            {isPending ? (
              <Skeleton className="h-10 w-64 rounded-none" />
            ) : viewMode === "all-time" ? (
              "All-Time"
            ) : currentCycle ? (
              currentCycle.label.replace("Cycle: ", "")
            ) : (
              "PORTFOLIO"
            )}
          </h1>
        </div>

        {cycles.length > 0 && viewMode !== "all-time" && (
          <div className="hidden md:flex items-center border border-border ledger-border bg-card overflow-hidden shrink-0 font-mono">
            <button 
              onClick={() => navigateCycle('prev')} 
              disabled={isPending || currentIndex >= cycles.length - 1} 
              className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 border-r border-border cursor-pointer disabled:cursor-not-allowed"
              aria-label="Previous paycheck cycle"
            >
              <ChevronLeft className="h-3.5 w-3.5 text-foreground" />
            </button>
            <button 
              onClick={() => navigateCycle('next')} 
              disabled={isPending || currentIndex <= 0} 
              className="px-3.5 py-2 hover:bg-muted transition-colors disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Next paycheck cycle"
            >
              <ChevronRight className="h-3.5 w-3.5 text-foreground" />
            </button>
          </div>
        )}
      </header>

      {/* 2. Trajectories (Exact Dashboard Structure) */}
      <section ref={chartSectionRef} className="space-y-4 md:space-y-6">
        {/* Controls Row: Mode Tabs on Left + View Modes on Right, Full-Width Compact Dropdown Below */}
        <div className="space-y-2 w-full">
          <div className="flex flex-row items-center justify-between gap-3 md:gap-4 overflow-x-auto pb-1 sm:pb-0 scrollbar-hide w-full">
            {/* Left: Simplified Mode Tabs */}
            <div className="flex items-center border border-border ledger-border bg-card overflow-hidden shrink-0">
              <button
                onClick={() => setSelectedChartMode("all")}
                className={cn(
                  "px-4 md:px-6 py-2 text-[9px] md:text-[10px] font-sans font-bold uppercase tracking-widest transition-all cursor-pointer",
                  selectedChartMode === "all" ? "bg-foreground text-background" : "hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                Total
              </button>
              <button
                onClick={() => setSelectedChartMode("compare")}
                className={cn(
                  "px-4 md:px-6 py-2 text-[9px] md:text-[10px] font-sans font-bold uppercase tracking-widest transition-all border-l border-border cursor-pointer",
                  selectedChartMode === "compare" ? "bg-foreground text-background" : "hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                Compare
              </button>
            </div>

            {/* Right: ONLY the 3 View Mode Icons hugging the right side */}
            <div className="flex items-center border border-border ledger-border bg-card overflow-hidden shrink-0 ml-auto">
              <button
                onClick={() => {
                  setViewMode("graph");
                  localStorage.removeItem("leger_pro_graph_dismissed_until");
                }}
                className={cn(
                  "px-3.5 md:px-4 py-2 transition-all cursor-pointer",
                  viewMode === "graph" ? "bg-foreground text-background" : "hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
                aria-label="Graph View"
                title="Graph View"
              >
                <TrendingUp className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setViewMode("calendar")}
                className={cn(
                  "px-3.5 md:px-4 py-2 transition-all border-l border-border cursor-pointer",
                  viewMode === "calendar" ? "bg-foreground text-background" : "hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
                aria-label="Calendar View"
                title="Calendar View"
              >
                <CalendarDays className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => {
                  setViewMode("all-time");
                  localStorage.removeItem("leger_pro_graph_dismissed_until");
                }}
                className={cn(
                  "px-3.5 md:px-4 py-2 transition-all border-l border-border cursor-pointer",
                  viewMode === "all-time" ? "bg-foreground text-background" : "hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
                aria-label="All-Time View"
                title="All-Time Global History"
              >
                <Globe className="h-3.5 w-3.5" />
              </button>
              {viewMode !== "calendar" && (
                <button
                  type="button"
                  onClick={handleToggleRuler}
                  className={cn(
                    "px-3.5 md:px-4 py-2 transition-all border-l border-border cursor-pointer",
                    rulerState.isActive ? "bg-foreground text-background font-bold shadow-xs" : "hover:bg-muted text-muted-foreground hover:text-foreground"
                  )}
                  aria-label="Ruler Measurement Tool"
                  title="Ruler Tool (Double tap & drag on chart to measure +€ and +%)"
                >
                  <Ruler className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Full-Width Trigger Button with Compact Floating Popup Menu */}
          {assets.length > 0 && (
            <div ref={selectorRef} className="relative w-full">
              <button
                type="button"
                onClick={() => setIsSelectorOpen(!isSelectorOpen)}
                className="w-full h-7 sm:h-7.5 px-3 bg-card border border-border ledger-border flex items-center justify-between text-foreground font-mono text-[9px] uppercase tracking-wider cursor-pointer hover:bg-muted/40 transition-colors select-none"
              >
                <span className="truncate text-left flex items-center gap-2">
                  <span>{currentModeLabel}</span>
                  {selectedTimeframe === "1d" && intradaySessionDate && (
                    <span className="text-[8px] font-mono text-muted-foreground font-normal tracking-wider">
                      · {intradaySessionDate}
                    </span>
                  )}
                </span>
                <ChevronDown className={cn("h-3 w-3 text-muted-foreground transition-transform duration-200 shrink-0 ml-2", isSelectorOpen && "rotate-180")} />
              </button>

              {/* Compact Floating Popup Menu (Fluid spring unfold) */}
              <AnimatePresence>
                {isSelectorOpen && (
                  <motion.div
                    initial={{ opacity: 0, scaleY: 0.85, y: -4, transformOrigin: "top" }}
                    animate={{ opacity: 1, scaleY: 1, y: 0, transformOrigin: "top" }}
                    exit={{ opacity: 0, scaleY: 0.9, y: -4, transformOrigin: "top" }}
                    transition={{ type: "spring", stiffness: 420, damping: 28, mass: 0.6 }}
                    className="absolute top-full left-0 mt-1 w-full max-w-[280px] sm:max-w-[320px] bg-card/95 backdrop-blur-xl border border-border ledger-border shadow-2xl z-50 p-1 font-mono text-[9px] uppercase tracking-wider max-h-[280px] overflow-y-auto space-y-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChartMode("all");
                        setIsSelectorOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer",
                        selectedChartMode === "all" ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                      )}
                    >
                      <span>TOTAL PORTFOLIO VALUATION</span>
                      {selectedChartMode === "all" && <Check className="h-3 w-3 shrink-0 ml-2" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChartMode("compare");
                        setIsSelectorOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer",
                        selectedChartMode === "compare" ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                      )}
                    >
                      <span>MULTI-ASSET COMPARISON (ALL)</span>
                      {selectedChartMode === "compare" && <Check className="h-3 w-3 shrink-0 ml-2" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChartMode("stock_etf");
                        setIsSelectorOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer",
                        selectedChartMode === "stock_etf" ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                      )}
                    >
                      <span>STOCKS & ETFS</span>
                      {selectedChartMode === "stock_etf" && <Check className="h-3 w-3 shrink-0 ml-2" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChartMode("crypto");
                        setIsSelectorOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer",
                        selectedChartMode === "crypto" ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                      )}
                    >
                      <span>CRYPTO</span>
                      {selectedChartMode === "crypto" && <Check className="h-3 w-3 shrink-0 ml-2" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChartMode("commodity");
                        setIsSelectorOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer",
                        selectedChartMode === "commodity" ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                      )}
                    >
                      <span>COMMODITIES</span>
                      {selectedChartMode === "commodity" && <Check className="h-3 w-3 shrink-0 ml-2" />}
                    </button>

                    <div className="pt-1.5 pb-0.5 px-2.5 text-[8px] font-bold text-muted-foreground border-t border-border/40 tracking-widest">
                      INDIVIDUAL HOLDINGS
                    </div>

                    {assets.map((a) => {
                      const isSelected = selectedChartMode === a.id;
                      const label = a.symbol ? `${a.symbol.toUpperCase()} - ${a.asset_name}` : a.asset_name;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => {
                            setSelectedChartMode(a.id);
                            setIsSelectorOpen(false);
                          }}
                          className={cn(
                            "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer truncate",
                            isSelected ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                          )}
                        >
                          <span className="truncate">{label}</span>
                          {isSelected && <Check className="h-3 w-3 shrink-0 ml-2" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* Chart Card Box */}
        <div className="min-h-[290px] md:min-h-[350px] h-fit w-full border border-border ledger-border p-4 sm:p-6 bg-card/30 relative overflow-hidden flex flex-col items-center justify-center" data-no-swipe="true">
          {!isLoading && !isPro && (
            <div className="absolute inset-0 z-30 bg-background/95 backdrop-blur-md flex flex-col items-center justify-center p-4 text-center">
              <ProLockOverlay
                title="PORTFOLIO TRAJECTORY & ANALYTICS"
                description="Upgrade to LEGER_OS PRO to unlock multi-asset historical valuation charts and holdings analytics."
              />
            </div>
          )}

          {viewMode === "calendar" ? (
            <div className="w-full">
              <div className="w-full grid grid-cols-7 border-t border-l border-border ledger-border bg-card/20">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                  <div key={day} className="p-2 border-r border-b border-border text-center bg-secondary/20 font-mono font-bold text-[9px] uppercase tracking-wider text-muted-foreground">
                    {day}
                  </div>
                ))}
                {Array.from({ length: chartData.length }, (_, i) => {
                  const pt = chartData[i];
                  if (!pt) return null;
                  const date = new Date(pt.date);
                  const isFirst = i === 0;
                  const dayOfWeek = date.getDay();
                  const adjustedDayOfWeek = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

                  const cells = [];
                  if (isFirst) {
                    for (let j = 0; j < adjustedDayOfWeek; j++) {
                      cells.push(
                        <div key={`empty-${j}`} className="border-r border-b border-border bg-secondary/5 h-20 md:h-24" />
                      );
                    }
                  }

                  const todayStr = new Date().toISOString().split("T")[0];
                  const isToday = pt.date === todayStr;
                  const hasVal = pt.actualValuation != null;
                  const returnSign = (pt.dayReturn || 0) >= 0;

                  cells.push(
                    <div
                      key={pt.date}
                      className={cn(
                        "border-r border-b border-border h-20 md:h-24 p-2 relative group hover:bg-secondary/30 transition-all duration-300 select-none flex flex-col justify-between",
                        isToday ? "bg-foreground/5 shadow-inner" : "bg-card/40",
                        hasVal && pt.dayReturn && pt.dayReturn > 0 && "bg-emerald-500/[0.03]",
                        hasVal && pt.dayReturn && pt.dayReturn < 0 && "bg-destructive/[0.03]"
                      )}
                    >
                      {hasVal && pt.dayReturn != null && pt.dayReturn !== 0 && (
                        <div
                          className={cn(
                            "absolute top-0 left-0 w-full h-0.5 opacity-60",
                            returnSign ? "bg-emerald-500" : "bg-destructive"
                          )}
                        />
                      )}
                      <span className="text-[9px] md:text-[10px] font-mono text-muted-foreground">
                        {date.getUTCDate()}
                      </span>
                      {hasVal ? (
                        <div className="space-y-0.5">
                          <div className="text-[9px] md:text-[10px] font-mono font-bold text-foreground">
                            <PrivacyValue>{currencySymbol}{format2Decimals(pt.actualValuation ?? 0)}</PrivacyValue>
                          </div>
                          {pt.dayReturn != null && pt.dayReturn !== 0 && (
                            <div className={cn("text-[8px] font-mono font-semibold", returnSign ? "text-emerald-500" : "text-destructive")}>
                              <PrivacyValue>{returnSign ? "+" : ""}{currencySymbol}{format2Decimals(pt.dayReturn)}</PrivacyValue>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[8px] font-mono text-muted-foreground/40">—</span>
                      )}
                    </div>
                  );
                  return cells;
                })}
              </div>
            </div>
          ) : (
            <>
              {/* Multi-Asset Comparison Color Legend */}
              {selectedChartMode === "compare" && assets.length > 0 && (
                <div className="w-full flex flex-wrap items-center gap-2 pb-3 mb-2 border-b border-border/30">
                  {assets.map((a, idx) => {
                    const color = ASSET_LINE_COLORS[idx % ASSET_LINE_COLORS.length];
                    const currVal = (Number(a.quantity) || 0) * (Number(a.current_price) || Number(a.buy_price) || 0);
                    return (
                      <div key={a.id} className="flex items-center gap-1.5 bg-secondary/30 px-2 py-0.5 border border-border/60 font-mono text-[9px]">
                        <span className="h-2 w-2 rounded-xs shrink-0" style={{ backgroundColor: color }} />
                        <span className="font-bold uppercase text-foreground">{a.symbol?.toUpperCase() || a.asset_name}</span>
                        <span className="text-muted-foreground font-bold">({currencySymbol}{format2Decimals(currVal)})</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Recharts Area Chart */}
              <div 
                ref={chartContainerRef}
                onPointerDown={handleChartPointerDown}
                onPointerMove={handleChartPointerMove}
                onPointerUp={handleChartPointerUp}
                onPointerCancel={handleChartPointerUp}
                onTouchStart={handleChartTouchStart}
                onTouchMove={handleChartTouchMove}
                onTouchEnd={handleChartTouchEnd}
                onTouchCancel={handleChartTouchEnd}
                className={cn(
                  "h-[300px] md:h-[350px] w-full cursor-pointer relative select-none outline-none focus:outline-none [&_.recharts-surface]:outline-none [&_.recharts-wrapper]:outline-none",
                  rulerState.isDragging || rulerState.isActive ? "touch-none" : "touch-pan-y"
                )} 
                data-no-swipe="true"
              >
                {/* Empty State Overlay when no active positions exist in cycle */}
                {isChartEmpty && (
                  <div className="absolute inset-0 z-30 bg-background/95 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
                    <div className="max-w-md w-full space-y-4">
                      <div className="w-11 h-11 rounded-none bg-secondary/40 border border-border flex items-center justify-center mx-auto text-foreground shadow-sm">
                        <TrendingUp className="h-5 w-5" />
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-sm sm:text-base font-bold font-mono uppercase tracking-wider text-foreground">
                          Portfolio Engine Calibrated
                        </h3>
                        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                          Add your first stock, crypto, or commodity holding to begin generating daily valuation curves.
                        </p>
                      </div>
                      <Button
                        onClick={() => {
                          setIsCustomMode(false);
                          setIsAddModalOpen(true);
                        }}
                        className="w-full sm:w-auto h-11 rounded-none bg-foreground text-background hover:bg-foreground/90 font-mono text-xs uppercase font-bold tracking-wider cursor-pointer flex items-center justify-center gap-2 px-5 shadow-sm"
                      >
                        <Plus className="h-4 w-4" /> Add Position
                      </Button>
                    </div>
                  </div>
                )}

                {/* Interactive Y-Axis Drag Zoom Strip (Narrow hitbox strictly over left Y-axis labels) */}
                <div
                  data-zoom-strip="true"
                  className={cn(
                    "absolute left-0 top-0 bottom-6 w-[28px] z-10 cursor-ns-resize touch-none select-none group",
                    isYDragging ? "cursor-grabbing bg-foreground/[0.06]" : "hover:bg-foreground/[0.03]"
                  )}
                  title="Drag up/down on Y-axis to zoom vertical scale · Double click to reset"
                  onPointerDown={handleYAxisPointerDown}
                  onPointerMove={handleYAxisPointerMove}
                  onPointerUp={handleYAxisPointerUp}
                  onPointerCancel={handleYAxisPointerUp}
                  onDoubleClick={handleYAxisDoubleClick}
                  onWheel={handleYAxisWheel}
                >
                  <div 
                    className={cn(
                      "absolute inset-y-2 left-0.5 w-0.5 bg-foreground/30 transition-opacity",
                      isYDragging ? "opacity-100 bg-foreground/60" : "opacity-0 group-hover:opacity-100"
                    )} 
                  />
                </div>

                {/* Floating Reset Zoom Badge when manual zoom is active */}
                {yZoomMultiplier !== 1.0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setYZoomMultiplier(1.0);
                      toast.success("Vertical zoom reset to auto");
                    }}
                    className="absolute top-2 left-8 z-30 flex items-center gap-1.5 px-2 py-0.5 bg-card/90 backdrop-blur-xs border border-border text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-all cursor-pointer shadow-xs"
                  >
                    <ArrowUpDown className="h-2.5 w-2.5" />
                    <span>ZOOM {yZoomMultiplier > 1 ? `+${Math.round((yZoomMultiplier - 1) * 100)}%` : `-${Math.round((1 - yZoomMultiplier) * 100)}%`}</span>
                    <span className="text-[8px] text-muted-foreground/60 border-l border-border/60 pl-1">RESET</span>
                  </button>
                )}

                {/* Ruler Overlay (SVG + Floating HUD Badge) */}
                {rulerState.isActive && rulerMetrics && (
                  <>
                    <svg className="absolute inset-0 w-full h-full pointer-events-none z-30 overflow-visible">
                      <defs>
                        <linearGradient id="rulerShadeGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"} stopOpacity={0.12} />
                          <stop offset="100%" stopColor={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>

                      {/* Shaded Area between Point A and Point B */}
                      <rect
                        x={rulerMetrics.minX}
                        y={12}
                        width={Math.max(1, rulerMetrics.maxX - rulerMetrics.minX)}
                        height={Math.max(1, (chartContainerRef.current?.clientHeight || 300) - 36)}
                        fill="url(#rulerShadeGradient)"
                        stroke={rulerMetrics.isPositive ? "rgba(16, 185, 129, 0.25)" : "rgba(244, 63, 94, 0.25)"}
                        strokeWidth={1}
                        strokeDasharray="2 2"
                      />

                      {/* Vertical Guide Line at Start */}
                      <line
                        x1={rulerMetrics.pStart.x}
                        y1={12}
                        x2={rulerMetrics.pStart.x}
                        y2={(chartContainerRef.current?.clientHeight || 300) - 24}
                        stroke={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                        opacity={0.7}
                      />

                      {/* Vertical Guide Line at End */}
                      <line
                        x1={rulerMetrics.pEnd.x}
                        y1={12}
                        x2={rulerMetrics.pEnd.x}
                        y2={(chartContainerRef.current?.clientHeight || 300) - 24}
                        stroke={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        strokeWidth={1.5}
                        strokeDasharray="3 3"
                        opacity={0.7}
                      />

                      {/* Horizontal Baseline from Start to End X */}
                      <line
                        x1={rulerMetrics.pStart.x}
                        y1={rulerMetrics.pStart.y}
                        x2={rulerMetrics.pEnd.x}
                        y2={rulerMetrics.pStart.y}
                        stroke="var(--foreground)"
                        strokeWidth={1}
                        strokeDasharray="2 2"
                        opacity={0.35}
                      />

                      {/* Vertical Delta Bracket at End */}
                      <line
                        x1={rulerMetrics.pEnd.x}
                        y1={rulerMetrics.pStart.y}
                        x2={rulerMetrics.pEnd.x}
                        y2={rulerMetrics.pEnd.y}
                        stroke={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        strokeWidth={2}
                        opacity={0.9}
                      />

                      {/* Direct Slope Line Connecting Start and End */}
                      <line
                        x1={rulerMetrics.pStart.x}
                        y1={rulerMetrics.pStart.y}
                        x2={rulerMetrics.pEnd.x}
                        y2={rulerMetrics.pEnd.y}
                        stroke={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        strokeWidth={2.5}
                      />

                      {/* Start Point Node A */}
                      <circle
                        cx={rulerMetrics.pStart.x}
                        cy={rulerMetrics.pStart.y}
                        r={9}
                        fill={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        opacity={0.25}
                        className="animate-pulse"
                      />
                      <circle
                        cx={rulerMetrics.pStart.x}
                        cy={rulerMetrics.pStart.y}
                        r={4.5}
                        fill="var(--background)"
                        stroke={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        strokeWidth={2.5}
                      />

                      {/* End Point Node B */}
                      <circle
                        cx={rulerMetrics.pEnd.x}
                        cy={rulerMetrics.pEnd.y}
                        r={9}
                        fill={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        opacity={0.25}
                        className="animate-pulse"
                      />
                      <circle
                        cx={rulerMetrics.pEnd.x}
                        cy={rulerMetrics.pEnd.y}
                        r={4.5}
                        fill={rulerMetrics.isPositive ? "#10b981" : "#f43f5e"}
                        stroke="var(--background)"
                        strokeWidth={2.5}
                      />
                    </svg>

                    {/* Floating Ruler HUD Badge - Ghosted with frozen metrics during drag to prevent spamming */}
                    {rulerMetrics && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.92, y: -4 }}
                        animate={{ 
                          opacity: rulerState.isDragging ? 0.35 : 1, 
                          scale: 1, 
                          y: 0 
                        }}
                        exit={{ opacity: 0, scale: 0.92, y: -4 }}
                        transition={{ type: "spring", stiffness: 380, damping: 26 }}
                        className={cn(
                          "absolute z-40 p-2 sm:p-2.5 bg-card/95 backdrop-blur-xl border ledger-border shadow-[0_12px_32px_rgba(0,0,0,0.6)] font-mono select-none flex flex-col gap-1 w-[200px] sm:w-[230px] transition-[opacity,top] duration-150",
                          rulerState.isDragging ? "pointer-events-none" : "pointer-events-auto",
                          (committedCardMetrics?.isPositive ?? rulerMetrics.isPositive) ? "border-emerald-500/40" : "border-rose-500/40"
                        )}
                        style={{
                          left: `${Math.max(10, Math.min((chartContainerRef.current?.clientWidth || 360) - 240, rulerMetrics.midX - 110))}px`,
                          top: rulerMetrics.minY > 95
                            ? `${Math.max(8, rulerMetrics.minY - 85)}px`
                            : `${Math.min((chartContainerRef.current?.clientHeight || 260) - 85, rulerMetrics.maxY + 18)}px`,
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="w-full flex items-center justify-between gap-2 border-b border-border/60 pb-1">
                          <div className="flex items-center gap-1.5 text-[8px] font-bold uppercase tracking-wider text-muted-foreground">
                            <Ruler className="h-3 w-3 text-foreground shrink-0" />
                            <span>RULER MEASUREMENT</span>
                          </div>
                          <button
                            type="button"
                            onClick={handleDismissRuler}
                            className="p-0.5 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
                            title="Dismiss ruler"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Metric Row: +€X.XX (+X.XX%) */}
                        {(() => {
                          const cardData = (rulerState.isDragging && committedCardMetrics) ? committedCardMetrics : rulerMetrics;
                          return (
                            <>
                              <div className="flex items-center justify-between gap-2 py-0.5">
                                <span className={cn("text-sm sm:text-base font-bold tracking-tight font-mono", cardData.isPositive ? "text-emerald-500" : "text-rose-500")}>
                                  <PrivacyValue>
                                    {cardData.isPositive ? "+" : "-"}{currencySymbol}{format2Decimals(Math.abs(cardData.deltaVal))}
                                  </PrivacyValue>
                                </span>
                                <span className={cn(
                                  "text-[9px] sm:text-[9.5px] font-bold px-1.5 py-0.5 border font-mono",
                                  cardData.isPositive ? "text-emerald-500 bg-emerald-500/10 border-emerald-500/30" : "text-rose-500 bg-rose-500/10 border-rose-500/30"
                                )}>
                                  <PrivacyValue>
                                    {cardData.isPositive ? "+" : ""}{cardData.deltaPct.toFixed(2)}%
                                  </PrivacyValue>
                                </span>
                              </div>

                              {/* Subtitle Details: Duration & Price Trajectory */}
                              <div className="w-full text-[8px] sm:text-[8.5px] text-muted-foreground flex items-center justify-between gap-1.5 pt-0.5 border-t border-border/40">
                                <span className="font-bold text-foreground shrink-0">{cardData.spanLabel}</span>
                                <span className="truncate text-right">
                                  <PrivacyValue>
                                    {currencySymbol}{format2Decimals(cardData.valStart)} → {currencySymbol}{format2Decimals(cardData.valEnd)}
                                  </PrivacyValue>
                                </span>
                              </div>
                            </>
                          );
                        })()}
                      </motion.div>
                    )}
                  </>
                )}

                <ResponsiveContainer width="100%" height="100%">
                  <RechartsAreaChart
                    key={`chart_${selectedTimeframe}_${selectedChartMode}_${activeDisplayChartData.length}`}
                    data={activeDisplayChartData}
                    margin={{ top: 12, right: 10, left: -20, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="activeGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--foreground)" stopOpacity={0.15}/>
                        <stop offset="95%" stopColor="var(--foreground)" stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                    <XAxis
                      key={`xaxis_${selectedTimeframe}_${selectedChartMode}_${activeDisplayChartData.length}`}
                      dataKey="dateLabel"
                      ticks={portfolioXAxisTicks}
                      interval={0}
                      axisLine={false}
                      tickLine={false}
                      style={{ fontSize: "9px", fontFamily: "var(--font-geist-mono)", fill: "#86868B" }}
                      dy={10}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      domain={yAxisDomain}
                      ticks={yAxisTicks}
                      allowDataOverflow={true}
                      style={{ fontSize: "9px", fontFamily: "var(--font-geist-mono)", fill: "#86868B" }}
                      tickFormatter={yAxisTickFormatter}
                    />
                    <RechartsTooltip 
                      content={
                        <CustomPortfolioTooltip 
                          formatCurrency={formatCurrency} 
                          selectedChartMode={selectedChartMode} 
                          assets={assets} 
                          isDismissed={isTooltipDismissed || rulerState.isActive}
                          isMobile={isMobile}
                        />
                      }
                      cursor={isTooltipDismissed || rulerState.isActive ? false : { stroke: "var(--border)", strokeWidth: 1 }}
                      position={{ x: 0, y: 0 }}
                      wrapperStyle={{ pointerEvents: "none", zIndex: 40, width: "100%", height: "100%", left: 0, top: 0, border: "none", outline: "none", boxShadow: "none" }}
                    />
                    {/* Multi-Asset Comparison Lines (Dedicated Compare Mode) */}
                    {selectedChartMode === "compare" && assets.map((a, idx) => {
                      const color = ASSET_LINE_COLORS[idx % ASSET_LINE_COLORS.length];
                      return (
                        <RechartsArea
                          key={`compare_${a.id}`}
                          type={chartCurve}
                          dataKey={`asset_${a.id}`}
                          stroke={color}
                          strokeWidth={2}
                          fill="none"
                          name={a.symbol?.toUpperCase() || a.asset_name}
                          connectNulls={false}
                          baseValue="dataMin"
                          isAnimationActive={true}
                          animationBegin={0}
                          animationDuration={220}
                          animationEasing="ease-out"
                        />
                      );
                    })}
                    {/* Intraday High/Low Range Channel (Total Mode Only) - Colored High/Low Points */}
                    {selectedChartMode === "all" && (
                      <RechartsArea
                        type={chartCurve}
                        dataKey="maxValuation"
                        stroke="none"
                        strokeWidth={0}
                        fill="none"
                        name="Day High (Max)"
                        connectNulls={false}
                        baseValue="dataMin"
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={220}
                        animationEasing="ease-out"
                        activeDot={(props: any) => {
                          if (isTooltipDismissed) return null;
                          const { cx, cy, payload } = props;
                          if (!payload || payload.maxValuation == null) return null;
                          return (
                            <circle
                              key={`max-dot-${cx}-${cy}`}
                              cx={cx}
                              cy={cy}
                              r={4.5}
                              fill="#10b981"
                              stroke="#09090b"
                              strokeWidth={2}
                            />
                          );
                        }}
                      />
                    )}
                    {selectedChartMode === "all" && (
                      <RechartsArea
                        type={chartCurve}
                        dataKey="minValuation"
                        stroke="none"
                        strokeWidth={0}
                        fill="none"
                        name="Day Low (Min)"
                        connectNulls={false}
                        baseValue="dataMin"
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={220}
                        animationEasing="ease-out"
                        activeDot={(props: any) => {
                          if (isTooltipDismissed) return null;
                          const { cx, cy, payload } = props;
                          if (!payload || payload.minValuation == null) return null;
                          return (
                            <circle
                              key={`min-dot-${cx}-${cy}`}
                              cx={cx}
                              cy={cy}
                              r={4.5}
                              fill="#f43f5e"
                              stroke="#09090b"
                              strokeWidth={2}
                            />
                          );
                        }}
                      />
                    )}
                    {selectedChartMode !== "compare" && (
                      <RechartsArea
                        type={chartCurve}
                        dataKey="actualValuation"
                        stroke="var(--foreground)"
                        strokeWidth={2}
                        fill="url(#activeGradient)"
                        fillOpacity={1}
                        name="Closing Valuation"
                        connectNulls={false}
                        baseValue="dataMin"
                        isAnimationActive={true}
                        animationBegin={0}
                        animationDuration={220}
                        animationEasing="ease-out"
                        activeDot={(props: any) => {
                          if (isTooltipDismissed) return null;
                          const { cx, cy } = props;
                          return (
                            <circle
                              key={`actual-dot-${cx}-${cy}`}
                              cx={cx}
                              cy={cy}
                              r={5}
                              fill="var(--foreground)"
                              stroke="#09090b"
                              strokeWidth={2}
                            />
                          );
                        }}
                      />
                    )}
                  </RechartsAreaChart>
                </ResponsiveContainer>
              </div>

              {/* Timeframe Selector under graph inside the card (100% Full Width Grid) */}
              <div className="w-full pt-3 mt-1 border-t border-border/40 select-none">
                <div className="grid grid-cols-4 w-full gap-1 sm:gap-1.5">
                  {[
                    { id: "1d", label: "1D" },
                    { id: "1w", label: "1W" },
                    { id: "1y", label: "1Y" },
                    { id: "cycle", label: "CYCLE" },
                  ].map((tf) => {
                    const isActive = selectedTimeframe === tf.id;
                    return (
                      <button
                        key={tf.id}
                        type="button"
                        onClick={() => {
                          setSelectedTimeframe(tf.id as any);
                          if (viewMode === "all-time") {
                            setViewMode("graph");
                          }
                        }}
                        className={cn(
                          "w-full py-1.5 sm:py-1 text-[8.5px] sm:text-[9px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-all flex items-center justify-center text-center",
                          isActive
                            ? "bg-foreground border-foreground text-background font-black shadow-xs"
                            : "bg-card/60 border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                        )}
                      >
                        {tf.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 3. Executive Investment Summary Cards (1 Big, 2 Side by Side - Exact Dashboard Layout) */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        {/* Card 1: Portfolio Valuation (Big - col-span-2 on mobile, col-span-1 on desktop) */}
        <div className="col-span-2 md:col-span-1 min-w-0">
          <Tilt rotationFactor={6} className="p-4 sm:p-6 md:p-8 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-start gap-2 sm:gap-3 glow-card h-full min-w-0">
            <span className="technical-label text-[8px] sm:text-[9px] border-b border-dotted border-muted-foreground/30 w-fit z-10 whitespace-nowrap truncate">PORTFOLIO VALUATION</span>
            <div className="text-2xl sm:text-3xl md:text-5xl font-mono font-bold tracking-tighter truncate tabular-nums z-10">
              <PrivacyValue>{formatCurrency(metrics.displayValuation)}</PrivacyValue>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 min-w-0 z-10 mt-auto">
              <span className={cn(
                "px-1.5 py-0.5 border text-[8px] sm:text-[9px] font-mono font-bold uppercase truncate max-w-full inline-block",
                metrics.displayChange >= 0
                  ? "text-emerald-500 border-emerald-500/20 bg-emerald-500/5"
                  : "text-rose-500 border-rose-500/20 bg-rose-500/5"
              )}>
                <PrivacyValue>
                  {metrics.displayChange >= 0 ? "+" : ""}{formatCurrency(metrics.displayChange)} ({metrics.displayChangePct >= 0 ? "+" : ""}{format2Decimals(metrics.displayChangePct)}%)
                </PrivacyValue>
              </span>
              <span className="text-[8px] sm:text-[9px] text-muted-foreground/70 uppercase font-mono tracking-widest font-semibold shrink-0">
                {metrics.isCurrentCycle ? "24H" : "CYCLE"}
              </span>
            </div>
            <ClippedCircle circleClassName="bg-foreground/5" circleSize={400} />
          </Tilt>
        </div>

        {/* Card 2: Invested Capital (col-span-1) */}
        <div 
          onClick={() => {
            setInvestedInputStr(metrics.isManualInvested ? String(metrics.totalInvested) : "");
            setIsInvestedDrawerOpen(true);
          }}
          className="col-span-1 min-w-0 cursor-pointer"
        >
          <Tilt 
            rotationFactor={6} 
            className="p-3.5 sm:p-6 md:p-8 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-between glow-card h-full min-w-0 hover:border-foreground/30 transition-all select-none"
          >
            <div className="flex items-center justify-between z-10 w-full">
              <span className="technical-label text-[8px] sm:text-[9px] border-b border-dotted border-muted-foreground/30 w-fit whitespace-nowrap truncate">
                INVESTED CAPITAL
              </span>
              {metrics.isManualInvested && (
                <span className="text-[8px] sm:text-[9px] text-muted-foreground/70 uppercase font-mono tracking-widest font-semibold shrink-0">
                  MANUAL
                </span>
              )}
            </div>
            <div className="text-xl xs:text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-mono font-bold tracking-tighter truncate tabular-nums z-10 my-1 sm:my-2">
              <PrivacyValue>{formatCurrency(metrics.totalInvested)}</PrivacyValue>
            </div>
            <div className="flex items-center pt-0.5 min-w-0 z-10 mt-auto">
              <span className="px-1 sm:px-1.5 py-0.5 border border-border text-[7.5px] sm:text-[9px] font-mono font-bold uppercase bg-secondary/50 text-muted-foreground truncate max-w-full inline-block">
                {metrics.isManualInvested 
                  ? `NET DEPOSIT (AUTO: ${formatCurrency(metrics.calculatedInvested)})`
                  : `${assets.length} ACTIVE ${assets.length === 1 ? "HOLDING" : "HOLDINGS"}`
                }
              </span>
            </div>
            <ClippedCircle circleClassName="bg-foreground/5" circleSize={400} />
          </Tilt>
        </div>

        {/* Card 3: All-Time Return (col-span-1) */}
        <div className="col-span-1 min-w-0">
          <Tilt rotationFactor={6} className="p-3.5 sm:p-6 md:p-8 bg-card/20 border border-border relative group overflow-hidden flex flex-col justify-between glow-card h-full min-w-0">
            <span className="technical-label text-[8px] sm:text-[9px] border-b border-dotted border-muted-foreground/30 w-fit z-10 whitespace-nowrap truncate">
              {metrics.isCurrentCycle ? "ALL-TIME RETURN" : "CYCLE RETURN"}
            </span>
            <div className={cn(
              "text-xl xs:text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-mono font-bold tracking-tighter truncate tabular-nums z-10 my-1 sm:my-2",
              (metrics.isCurrentCycle ? metrics.totalPnL : metrics.displayChange) >= 0 ? "text-emerald-500" : "text-rose-500"
            )}>
              <PrivacyValue>
                {(metrics.isCurrentCycle ? metrics.totalPnL : metrics.displayChange) >= 0 ? "+" : ""}
                {formatCurrency(metrics.isCurrentCycle ? metrics.totalPnL : metrics.displayChange)}
              </PrivacyValue>
            </div>
            <div className="flex items-center pt-0.5 min-w-0 z-10 mt-auto">
              <span className={cn(
                "px-1 sm:px-1.5 py-0.5 border text-[7.5px] sm:text-[9px] font-mono font-bold uppercase truncate max-w-full inline-block",
                (metrics.isCurrentCycle ? metrics.totalPnLPercent : metrics.displayChangePct) >= 0
                  ? "text-emerald-500 border-emerald-500/20 bg-emerald-500/5"
                  : "text-rose-500 border-rose-500/20 bg-rose-500/5"
              )}>
                <PrivacyValue>
                  {(metrics.isCurrentCycle ? metrics.totalPnLPercent : metrics.displayChangePct) >= 0 ? "+" : ""}
                  {format2Decimals(metrics.isCurrentCycle ? metrics.totalPnLPercent : metrics.displayChangePct)}%
                </PrivacyValue>
              </span>
            </div>
            <ClippedCircle circleClassName="bg-foreground/5" circleSize={400} />
          </Tilt>
        </div>
      </div>

      {/* 3. Search + Dynamic Filter Tabs (Exact match to /memory page) */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground/50 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search holdings..."
            className="w-full h-8 pl-9 pr-3 text-xs bg-card border border-border/60 rounded-none focus:outline-none focus:border-foreground/30 font-sans text-foreground placeholder:text-muted-foreground/40"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-hide border-b border-border/30">
          <button
            onClick={() => setActiveTab("all")}
            className={cn(
              "px-3.5 py-1.5 text-[9px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-all shrink-0",
              activeTab === "all"
                ? "bg-foreground border-foreground text-background font-black"
                : "bg-card border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
            )}
          >
            All ({assets.length})
          </button>
          {Object.entries(ASSET_TYPE_CONFIG).map(([typeKey, config]) => {
            const count = assets.filter((a) => a.asset_type === typeKey).length;
            const isActive = activeTab === typeKey;
            return (
              <button
                key={typeKey}
                onClick={() => setActiveTab(typeKey)}
                className={cn(
                  "px-3.5 py-1.5 text-[9px] font-mono font-bold uppercase tracking-wider border cursor-pointer select-none transition-all shrink-0",
                  isActive
                    ? "bg-foreground border-foreground text-background font-black"
                    : "bg-card border-border/60 text-muted-foreground hover:border-border hover:text-foreground"
                )}
              >
                {config.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Full-Width Holdings Cards List */}
      <div className="space-y-3">
        {/* Sort & Change View Toolbar */}
        <div className="flex items-center justify-between pt-1 pb-1">
          {/* Left: Sort */}
          <div ref={sortRef} className="relative">
            <button
              type="button"
              onClick={() => setIsSortOpen(!isSortOpen)}
              className="flex items-center gap-1.5 text-xs font-mono font-medium text-muted-foreground hover:text-foreground cursor-pointer select-none transition-colors py-1"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span className="uppercase tracking-wider">Sort</span>
            </button>

            <AnimatePresence>
              {isSortOpen && (
                <motion.div
                  initial={{ opacity: 0, scaleY: 0.85, y: -4, transformOrigin: "top" }}
                  animate={{ opacity: 1, scaleY: 1, y: 0, transformOrigin: "top" }}
                  exit={{ opacity: 0, scaleY: 0.9, y: -4, transformOrigin: "top" }}
                  transition={{ type: "spring", stiffness: 420, damping: 28, mass: 0.6 }}
                  className="absolute top-full left-0 mt-1 w-60 bg-card/95 backdrop-blur-xl border border-border ledger-border shadow-2xl z-50 p-1 font-mono text-[9px] uppercase tracking-wider space-y-0.5"
                >
                  {[
                    { id: "valuation_desc", label: "Valuation (High to Low)" },
                    { id: "valuation_asc", label: "Valuation (Low to High)" },
                    { id: "pnl_desc", label: "Return % (High to Low)" },
                    { id: "pnl_asc", label: "Return % (Low to High)" },
                    { id: "cost_desc", label: "Invested Capital (High to Low)" },
                    { id: "name_asc", label: "Alphabetical (A - Z)" },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSortMode(opt.id as any);
                        setIsSortOpen(false);
                        try {
                          localStorage.setItem("leger_portfolio_sort_mode", opt.id);
                        } catch {}
                      }}
                      className={cn(
                        "w-full text-left px-2.5 py-1.5 transition-all duration-150 flex items-center justify-between cursor-pointer",
                        sortMode === opt.id ? "bg-foreground text-background font-bold" : "text-foreground hover:bg-muted/60 hover:pl-3"
                      )}
                    >
                      <span>{opt.label}</span>
                      {sortMode === opt.id && <Check className="h-3 w-3 shrink-0 ml-2" />}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right: Change View (Direct Togglable) */}
          <button
            type="button"
            onClick={() => {
              const next = holdingsView === "broker" ? "compact" : "broker";
              setHoldingsView(next);
              try {
                localStorage.setItem("leger_portfolio_holdings_view", next);
              } catch {}
            }}
            className="flex items-center gap-1.5 text-xs font-mono font-medium text-muted-foreground hover:text-foreground cursor-pointer select-none transition-colors py-1"
            title={holdingsView === "broker" ? "Switch to compact summary list" : "Switch to 3-column broker view"}
          >
            {holdingsView === "broker" ? <LayoutList className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />}
            <span className="uppercase tracking-wider">Change View</span>
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-border/40 pb-2 flex-wrap gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-xl md:text-2xl font-bold tracking-tighter uppercase font-sans">
              Holdings
            </h2>
            <span className="text-[10px] font-mono text-muted-foreground bg-secondary/40 px-2 py-0.5 border border-border/60 uppercase">
              {filteredAssets.length} {filteredAssets.length === 1 ? "Asset" : "Assets"}
            </span>
          </div>

          {/* Live Server Sync Status & 1-Minute Countdown Clock */}
          <SyncStatusBadge
            isSyncing={isSyncing}
            isAdmin={isAdmin}
            onSync={() => syncLiveMarketPrices(true, true)}
            className="px-2.5 py-1 border border-border/60 bg-card/60 text-muted-foreground font-mono text-[9px]"
          />
        </div>

        <div className="flex flex-col gap-2">
          {filteredAssets.length > 0 ? (
            filteredAssets.map((asset) => {
              const qty = Number(asset.quantity || 0);
              const buyP = Number(asset.buy_price || 0);
              const currP = Number(asset.current_price || buyP);

              const invested = qty * buyP;
              const valuation = qty * currP;
              const pnl = valuation - invested;
              const pnlPercent = invested > 0 ? (pnl / invested) * 100 : 0;
              const isExpanded = expandedAssetId === asset.id;

              return (
                <motion.div
                  layout
                  key={asset.id}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="bg-card/40 border border-border/80 hover:border-foreground/30 transition-colors p-3.5 space-y-2 w-full overflow-hidden"
                >
                  <div
                    onClick={() => setExpandedAssetId(isExpanded ? null : asset.id)}
                    className="cursor-pointer select-none space-y-2 w-full"
                  >
                    {/* Top Row */}
                    <div className="flex items-center justify-between gap-3 w-full">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AssetLogo symbol={asset.symbol} assetType={asset.asset_type} name={asset.asset_name} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={cn(
                              "font-bold uppercase text-foreground truncate",
                              holdingsView === "broker" ? "font-sans text-sm md:text-base" : "font-mono text-sm"
                            )}>
                              {asset.symbol || asset.asset_name}
                            </span>
                            <span className="inline-flex items-center justify-center text-[8.5px] font-mono leading-none px-2 py-0.5 rounded-full bg-secondary/60 border border-border/80 text-muted-foreground uppercase shrink-0 font-bold tracking-wider">
                              {asset.asset_type === "stock_etf" ? "STOCKS" : asset.asset_type.toUpperCase()}
                            </span>
                          </div>
                          <p className="text-[10.5px] font-mono text-muted-foreground mt-0.5 truncate">
                            {holdingsView === "broker" && asset.symbol
                              ? `${asset.symbol.toUpperCase()}, ${asset.asset_name}`
                              : `${formatSmartQuantity(qty)} @ ${currencySymbol}${formatSmartPrice(currP)}`}
                          </p>
                        </div>
                      </div>

                      {/* Right Action / Summary Metrics */}
                      <AnimatePresence mode="wait" initial={false}>
                        {holdingsView !== "broker" && (
                          <motion.div
                            key="metrics-summary"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.12, ease: "easeOut" }}
                            className="text-right shrink-0"
                          >
                            <p className="font-mono font-bold text-sm text-foreground">
                              <PrivacyValue>{currencySymbol}{valuation > 0 && valuation < 0.01 ? formatSmartPrice(valuation) : format2Decimals(valuation)}</PrivacyValue>
                            </p>
                            <p
                              className={cn(
                                "text-[10px] font-mono font-bold mt-0.5",
                                pnl >= 0 ? "text-emerald-500" : "text-rose-500"
                              )}
                            >
                              <PrivacyValue>
                                {pnl >= 0 ? "+" : ""}{format2Decimals(pnl)} ({pnlPercent >= 0 ? "+" : ""}{format2Decimals(pnlPercent)}%)
                              </PrivacyValue>
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* 3-Column Metrics Row (Clean Smooth Ease-Out Transition) */}
                    <AnimatePresence initial={false}>
                      {holdingsView === "broker" && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="overflow-hidden"
                        >
                          <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-border/30 text-xs font-mono">
                            {/* Col 1: Volume */}
                            <div>
                              <span className="technical-label text-[8.5px] text-muted-foreground uppercase block">Volume</span>
                              <p className="font-bold text-foreground truncate">{formatSmartQuantity(qty)}</p>
                              <p className="text-[9.5px] text-muted-foreground/80 truncate">@ <PrivacyValue>{currencySymbol}{formatSmartPrice(buyP)}</PrivacyValue></p>
                            </div>

                            {/* Col 2: Market Value */}
                            <div>
                              <span className="technical-label text-[8.5px] text-muted-foreground uppercase block">Market Value</span>
                              <p className="font-bold text-foreground truncate">
                                <PrivacyValue>{currencySymbol}{valuation > 0 && valuation < 0.01 ? formatSmartPrice(valuation) : format2Decimals(valuation)}</PrivacyValue>
                              </p>
                              {(() => {
                                const meta = asset.metadata || {};
                                const nativeCurr = (meta.native_currency || (asset.currency && asset.currency !== "EUR" ? asset.currency : "")).toUpperCase();
                                const nativePrice = typeof meta.native_price === "number" && meta.native_price > 0 ? meta.native_price : null;
                                const userCurr = (currency || "EUR").toUpperCase();
                                if (nativeCurr && nativeCurr !== userCurr && nativePrice) {
                                  const nativeSym = getCurrencySymbol(nativeCurr);
                                  return (
                                    <p className="text-[9.5px] text-muted-foreground/80 truncate">
                                      @ <PrivacyValue>{nativeSym}{formatSmartPrice(nativePrice)} / {currencySymbol}{formatSmartPrice(currP)}</PrivacyValue>
                                    </p>
                                  );
                                }
                                return (
                                  <p className="text-[9.5px] text-muted-foreground/80 truncate">
                                    @ <PrivacyValue>{currencySymbol}{formatSmartPrice(currP)}</PrivacyValue>
                                  </p>
                                );
                              })()}
                            </div>

                            {/* Col 3: Net Return */}
                            <div className="text-right">
                              <span className="technical-label text-[8.5px] text-muted-foreground uppercase block">Net Return</span>
                              <p className={cn("font-bold truncate", pnl >= 0 ? "text-emerald-500" : "text-rose-500")}>
                                <PrivacyValue>{pnl >= 0 ? "+" : ""}{format2Decimals(pnl)} {currencySymbol}</PrivacyValue>
                              </p>
                              <p className={cn("text-[9.5px] font-bold truncate", pnlPercent >= 0 ? "text-emerald-500" : "text-rose-500")}>
                                <PrivacyValue>{pnlPercent >= 0 ? "+" : ""}{format2Decimals(pnlPercent)}%</PrivacyValue>
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.15, ease: "easeOut" }}
                        className="border-t border-border bg-secondary/10 p-3 text-xs font-mono space-y-3 mt-2"
                      >
                        {(() => {
                          const meta = asset.metadata || {};
                          const userCurr = (currency || "EUR").toUpperCase();
                          const nativeCurr = (meta.native_currency || (asset.currency && asset.currency.toUpperCase() !== userCurr ? asset.currency : userCurr)).toUpperCase();
                          const isForeign = nativeCurr !== userCurr;
                          const nativePrice = typeof meta.native_price === "number" && meta.native_price > 0 ? meta.native_price : currP;
                          const nativeSym = getCurrencySymbol(nativeCurr);

                          // FX Rate & Impact calculation
                          const fxRate = typeof meta.fx_rate === "number" && meta.fx_rate > 0
                            ? meta.fx_rate
                            : (currP > 0 && nativePrice > 0 ? nativePrice / currP : 1.0);

                          const fxChange24h = typeof meta.fx_change_24h === "number" ? meta.fx_change_24h : null;
                          const buyFxRate = typeof meta.buy_fx_rate === "number" && meta.buy_fx_rate > 0
                            ? meta.buy_fx_rate
                            : (typeof meta.buy_native_price === "number" && meta.buy_native_price > 0 && buyP > 0 ? meta.buy_native_price / buyP : null);

                          // Calculate exact currency amount of net return attributable to Forex
                          let fxImpactAmount = 0;
                          let fxImpactPercent = 0;

                          if (isForeign) {
                            if (buyFxRate && buyFxRate > 0 && fxRate > 0) {
                              // Trading 212 standard: Quantity * NativePrice * (1/CurrentFX - 1/BuyFX)
                              fxImpactAmount = qty * nativePrice * ((1 / fxRate) - (1 / buyFxRate));
                            } else if (fxChange24h !== null) {
                              const factor = userCurr === "EUR" ? -fxChange24h / 100 : fxChange24h / 100;
                              fxImpactAmount = valuation * factor;
                            } else if (meta.fx_impact_amount !== undefined) {
                              fxImpactAmount = Number(meta.fx_impact_amount) || 0;
                            }

                            fxImpactPercent = invested > 0 ? (fxImpactAmount / invested) * 100 : 0;
                          }

                          return (
                            <div className="grid grid-cols-2 gap-3 text-[11px]">
                              {/* Row 1, Col 1: Buy Price */}
                              <div>
                                <span className="technical-label text-[9px]">BUY PRICE:</span>{" "}
                                <span className="text-foreground font-bold">
                                  <PrivacyValue>{currencySymbol}{formatSmartPrice(buyP)}</PrivacyValue>
                                </span>
                              </div>

                              {/* Row 1, Col 2: Market Price Native (or Market Price Base if domestic) */}
                              <div>
                                <span className="technical-label text-[9px]">
                                  {isForeign ? `MARKET PRICE (${nativeCurr}):` : `MARKET PRICE (${userCurr}):`}
                                </span>{" "}
                                <span className="text-foreground font-bold">
                                  <PrivacyValue>
                                    {isForeign ? `${nativeSym}${formatSmartPrice(nativePrice)}` : `${currencySymbol}${formatSmartPrice(currP)}`}
                                  </PrivacyValue>
                                </span>
                              </div>

                              {/* Row 2, Col 1: Cost Basis */}
                              <div>
                                <span className="technical-label text-[9px]">COST BASIS:</span>{" "}
                                <span className="text-foreground font-bold">
                                  <PrivacyValue>{currencySymbol}{invested > 0 && invested < 0.01 ? formatSmartPrice(invested) : format2Decimals(invested)}</PrivacyValue>
                                </span>
                              </div>

                              {/* Row 2, Col 2: Market Price Base (or Current Valuation if domestic) */}
                              <div>
                                <span className="technical-label text-[9px]">
                                  {isForeign ? `MARKET PRICE (${userCurr}):` : `CURRENT VALUATION:`}
                                </span>{" "}
                                <span className="text-foreground font-bold">
                                  <PrivacyValue>
                                    {isForeign
                                      ? `${currencySymbol}${formatSmartPrice(currP)}`
                                      : `${currencySymbol}${valuation > 0 && valuation < 0.01 ? formatSmartPrice(valuation) : format2Decimals(valuation)}`}
                                  </PrivacyValue>
                                </span>
                              </div>

                              {/* Row 3, Col 1: 24H Market Move */}
                              <div>
                                <span className="technical-label text-[9px]">24H MARKET MOVE:</span>{" "}
                                <span className={cn("font-bold font-mono", (meta.change24h || 0) >= 0 ? "text-emerald-500" : "text-rose-500")}>
                                  {(meta.change24h || 0) >= 0 ? "+" : ""}{meta.change24h !== undefined ? meta.change24h : 0}%
                                </span>
                              </div>

                              {/* Row 3, Col 2: FX Impact Currency Amount (or Domestic status) */}
                              <div>
                                <span className="technical-label text-[9px]">FX IMPACT:</span>{" "}
                                {isForeign ? (
                                  <span className={cn("font-bold font-mono", fxImpactAmount >= 0 ? "text-emerald-500" : "text-rose-500")}>
                                    <PrivacyValue>
                                      {fxImpactAmount >= 0 ? "+" : ""}{format2Decimals(fxImpactAmount)} {currencySymbol}
                                      <span className="text-[10px] ml-1">
                                        ({fxImpactPercent >= 0 ? "+" : ""}{format2Decimals(fxImpactPercent)}%)
                                      </span>
                                    </PrivacyValue>
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground font-bold font-mono">
                                    0.00 {currencySymbol} (DOMESTIC)
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        <div className="flex items-center justify-end gap-2 border-t border-border/40 pt-3">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectAssetChart(asset.id);
                            }}
                            className="h-8 rounded-none font-mono text-[9px] uppercase tracking-widest border-border hover:bg-secondary cursor-pointer"
                          >
                            <TrendingUp className="h-3 w-3 mr-1" /> Chart
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditModal(asset);
                            }}
                            className="h-8 rounded-none font-mono text-[9px] uppercase tracking-widest border-border hover:bg-secondary"
                          >
                            <Edit2 className="h-3 w-3 mr-1" /> Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTargetId(asset.id);
                              setDeleteConfirmOpen(true);
                            }}
                            disabled={deletingId === asset.id}
                            className="h-8 rounded-none font-mono text-[9px] uppercase tracking-widest text-rose-500 hover:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3 w-3 mr-1" /> Delete
                          </Button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })
          ) : (
            <div className="p-8 text-center font-mono text-xs text-muted-foreground border border-dashed border-border">
              NO TRANSACTIONS FOUND
            </div>
          )}
        </div>

        {/* 5. Visual Asset Allocation Treemap Card (Trading 212 standard) */}
        <AssetAllocationTreemap
          assets={assets}
          onSelectAsset={(id) => handleSelectAssetChart(id)}
        />
      </div>

      {/* Native Draggable Bottom Drawer mounted cleanly via Portal outside transformed containers */}
      {mounted && typeof document !== "undefined" && createPortal(
        <AnimatePresence mode="wait">
          {isAddModalOpen && (
            <motion.div
              key="drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setIsAddModalOpen(false)}
              className="fixed inset-0 z-[100010] bg-background/80 backdrop-blur-sm flex items-end justify-center font-mono p-0 sm:p-6 select-none"
            >
            <motion.div
              key="drawer-modal-container"
              onClick={(e) => e.stopPropagation()}
              initial={{ y: "100%", opacity: 0.95 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "100%", opacity: 0 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              drag="y"
              dragListener={false}
              dragControls={sheetDragControls}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 80 || info.velocity.y > 250) {
                  setIsAddModalOpen(false);
                }
              }}
              className="w-full max-w-xl bg-[#09090b] border-t sm:border border-border text-foreground shadow-2xl flex flex-col overflow-hidden max-h-[85vh] h-auto rounded-t-2xl sm:rounded-2xl justify-between z-[100010]"
            >
              {/* Top Drag Handle Bar */}
              <div 
                onPointerDown={(e) => sheetDragControls.start(e)}
                className="w-full flex justify-center py-2.5 cursor-grab active:cursor-grabbing border-b border-border/40 select-none shrink-0 bg-secondary/10 hover:bg-secondary/20 transition-colors touch-none"
              >
                <div className="w-12 h-1 bg-muted-foreground/40 rounded-full" />
              </div>

              {/* Drawer Header */}
              <div 
                onPointerDown={(e) => sheetDragControls.start(e)}
                className="px-5 py-3 border-b border-border flex items-center justify-between bg-card/40 shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
              >
                <div>
                  <h3 className="text-xs uppercase tracking-widest font-mono font-bold">
                    {editingAsset ? "EDIT POSITION" : "ADD POSITION"}
                  </h3>
                  <p className="text-[10px] text-muted-foreground uppercase font-mono mt-0.5">
                    Select a popular asset card below or configure custom asset.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="p-1.5 hover:bg-secondary border border-transparent hover:border-border transition-all cursor-pointer rounded"
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" />
                </button>
              </div>

              {/* Scrollable Form Content */}
              <div className="p-5 overflow-y-auto space-y-4 overscroll-contain">
                {/* Asset Selection List (Live Search or Curated Picks) */}
                {!editingAsset && (
                  <div className="space-y-3 border-b border-border/40 pb-4">
                    <div className="flex items-center justify-between">
                      <span className="technical-label text-[9px]">
                        {presetSearch.trim().length >= 2
                          ? "LIVE MARKET SEARCH RESULTS"
                          : "SELECT ASSET (POPULAR PICKS)"}
                      </span>
                      <button
                        type="button"
                        onClick={handleSelectCustomMode}
                        className={cn(
                          "text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 border transition-all cursor-pointer",
                          isCustomMode
                            ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30 font-bold"
                            : "bg-secondary/20 text-muted-foreground hover:text-foreground border-border"
                        )}
                      >
                        + Custom Unlisted Asset
                      </button>
                    </div>

                    <div className="relative">
                      {isSearchingApi ? (
                        <Loader2 className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground/60 animate-spin" />
                      ) : (
                        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground/40" />
                      )}
                      <Input
                        placeholder="SEARCH ANY STOCK, ETF, CRYPTO, OR COMMODITY..."
                        value={presetSearch}
                        onChange={(e) => setPresetSearch(e.target.value)}
                        className="pl-8 pr-8 text-[11px] h-8 rounded-none border-border/60 bg-secondary/10 uppercase"
                      />
                      {presetSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setPresetSearch("");
                            setApiSearchResults([]);
                          }}
                          className="absolute right-2 top-2 p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    {/* Results List: Live API Results or Curated Presets */}
                    <div className="flex flex-col gap-1.5 max-h-[36vh] sm:max-h-[38vh] overflow-y-auto scrollbar-thin p-0.5">
                      {isSearchingApi ? (
                        // Skeleton loading during API query
                        <div className="space-y-1.5">
                          {[1, 2, 3].map((idx) => (
                            <div
                              key={idx}
                              className="p-2 border border-border/40 bg-card/20 flex items-center justify-between gap-2.5 w-full animate-pulse"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="h-10 w-10 rounded-xl bg-secondary/40 shrink-0" />
                                <div className="space-y-1.5 min-w-0">
                                  <div className="h-3 w-16 bg-secondary/60 rounded" />
                                  <div className="h-2.5 w-28 bg-secondary/30 rounded" />
                                </div>
                              </div>
                              <div className="h-3 w-12 bg-secondary/30 rounded" />
                            </div>
                          ))}
                        </div>
                      ) : presetSearch.trim().length >= 2 ? (
                        // Live API search results
                        apiSearchResults.length > 0 ? (
                          apiSearchResults.map((item) => {
                            const isSelected = !isCustomMode && selectedPresetId === item.id;
                            const isFetchingPrice = fetchingPriceForSymbol === item.symbol;
                            return (
                              <div
                                key={item.id}
                                onClick={() => handleSelectApiSearchResult(item)}
                                className={cn(
                                  "p-2 border rounded-none cursor-pointer select-none transition-all flex items-center justify-between gap-2.5 w-full",
                                  isSelected
                                    ? "bg-emerald-500/10 border-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.15)]"
                                    : "bg-card/40 border-border hover:border-foreground/40 hover:bg-secondary/20"
                                )}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <AssetLogo
                                    symbol={item.symbol}
                                    assetType={item.type}
                                    name={item.name}
                                    customIconUrl={item.iconUrl}
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-bold text-xs uppercase text-foreground truncate font-mono">
                                        {item.symbol}
                                      </span>
                                      <span className="inline-flex items-center justify-center text-[8px] font-mono leading-none px-1.5 py-0.5 rounded-full bg-secondary/60 border border-border text-muted-foreground uppercase shrink-0 font-bold tracking-wider">
                                        {item.badgeLabel}
                                      </span>
                                      {item.exchange && (
                                        <span className="text-[8px] font-mono text-muted-foreground/60 uppercase truncate">
                                          {item.exchange}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-muted-foreground uppercase truncate font-mono mt-0.5">
                                      {item.name}
                                    </p>
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  {isFetchingPrice ? (
                                    <div className="flex items-center gap-1 text-[9px] font-mono text-muted-foreground">
                                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                      <span>PRICE...</span>
                                    </div>
                                  ) : isSelected ? (
                                    <span className="text-[8px] font-mono text-emerald-500 font-bold uppercase">
                                      ✓ SELECTED
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-mono text-muted-foreground uppercase hover:text-foreground">
                                      SELECT →
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          // No results matched
                          <div className="p-4 border border-dashed border-border bg-secondary/10 text-center space-y-2">
                            <p className="text-[10px] text-muted-foreground uppercase font-mono">
                              No live tickers found for &ldquo;{presetSearch.toUpperCase()}&rdquo;
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setIsCustomMode(true);
                                setSelectedPresetId("custom");
                                setFormData({
                                  asset_name: presetSearch.toUpperCase(),
                                  symbol: "",
                                  asset_type: "stock_etf",
                                  quantity: "1",
                                  buy_price: "",
                                  current_price: "",
                                  institution: "",
                                  notes: "",
                                });
                              }}
                              className="text-[10px] font-mono uppercase px-3 py-1 bg-secondary text-foreground hover:bg-muted border border-border transition-colors cursor-pointer"
                            >
                              + Create Custom Asset &ldquo;{presetSearch.toUpperCase()}&rdquo;
                            </button>
                          </div>
                        )
                      ) : (
                        // Default Curated Popular Presets
                        filteredPresets.map((preset) => {
                          const isSelected = !isCustomMode && selectedPresetId === preset.id;
                          const livePrice = presetLivePrices[preset.symbol.toUpperCase()] || preset.estPrice;
                          return (
                            <div
                              key={preset.id}
                              onClick={() => handleSelectPresetCard(preset)}
                              className={cn(
                                "p-2 border rounded-none cursor-pointer select-none transition-all flex items-center justify-between gap-2.5 w-full",
                                isSelected
                                  ? "bg-emerald-500/10 border-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.15)]"
                                  : "bg-card/40 border-border hover:border-foreground/40 hover:bg-secondary/20"
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <AssetLogo symbol={preset.symbol} assetType={preset.type} name={preset.name} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-xs uppercase text-foreground truncate font-mono">
                                      {preset.symbol}
                                    </span>
                                    <span className="inline-flex items-center justify-center text-[8px] font-mono leading-none px-1.5 py-0.5 rounded-full bg-secondary/60 border border-border text-muted-foreground uppercase shrink-0 font-bold tracking-wider">
                                      {preset.badgeLabel}
                                    </span>
                                  </div>
                                  <p className="text-[10px] text-muted-foreground uppercase truncate font-mono mt-0.5">
                                    {preset.name}
                                  </p>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <p className="text-xs font-mono font-bold text-foreground">
                                  €{formatSmartPrice(livePrice)}
                                </p>
                                {isSelected && (
                                  <span className="text-[8px] font-mono text-emerald-500 font-bold uppercase">
                                    ✓ SELECTED
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Position Form */}
                <form id="portfolio-asset-form" onSubmit={handleFormSubmit} className="space-y-4 font-mono text-xs">
                  {/* If custom mode or editing, show custom asset name & ticker inputs */}
                  {(isCustomMode || editingAsset) && (
                    <div className="grid grid-cols-2 gap-4 border-b border-border/40 pb-4">
                      <div className="space-y-1.5">
                        <Label className="technical-label">Asset Name *</Label>
                        <Input
                          placeholder="e.g. APPLE INC or BITCOIN"
                          value={formData.asset_name}
                          onChange={(e) => setFormData({ ...formData, asset_name: e.target.value })}
                          className="rounded-none h-10 sm:h-9 text-base sm:text-xs uppercase"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label className="technical-label">Ticker Symbol</Label>
                        <Input
                          placeholder="AAPL, BTC"
                          value={formData.symbol}
                          onChange={(e) => setFormData({ ...formData, symbol: e.target.value.toUpperCase() })}
                          className="rounded-none h-10 sm:h-9 text-base sm:text-xs uppercase font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-4">
                    {/* Price Input Mode Selector */}
                    <div className="flex items-center justify-between border-b border-border/40 pb-2">
                      <Label className="technical-label">Entry Mode</Label>
                      <div className="flex items-center gap-1 border border-border/80 p-0.5 bg-secondary/30">
                        <button
                          type="button"
                          onClick={() => {
                            setPriceInputMode("unit");
                          }}
                          className={cn(
                            "px-2.5 py-1 text-[9px] font-mono font-bold uppercase transition-all select-none cursor-pointer",
                            priceInputMode === "unit" ? "bg-foreground text-background font-black shadow-sm" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          Price per Share
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPriceInputMode("total");
                            const q = parseFloat(formData.quantity);
                            const b = parseFloat(formData.buy_price);
                            if (!isNaN(q) && !isNaN(b) && q > 0 && b > 0) {
                              setTotalSpentInput((q * b).toFixed(2));
                            }
                          }}
                          className={cn(
                            "px-2.5 py-1 text-[9px] font-mono font-bold uppercase transition-all select-none cursor-pointer",
                            priceInputMode === "total" ? "bg-foreground text-background font-black shadow-sm" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          Total Invested ({currencySymbol})
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="technical-label">Quantity *</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="1"
                          value={formData.quantity}
                          onChange={(e) => {
                            const qVal = e.target.value;
                            setFormData((prev) => {
                              const updated = { ...prev, quantity: qVal };
                              if (priceInputMode === "total") {
                                const tot = parseFloat(totalSpentInput);
                                const q = parseFloat(qVal);
                                if (!isNaN(tot) && !isNaN(q) && q > 0) {
                                  const unitP = (tot / q).toFixed(4);
                                  updated.buy_price = unitP;
                                  updated.current_price = unitP;
                                }
                              }
                              return updated;
                            });
                          }}
                          className="rounded-none h-10 sm:h-9 text-base sm:text-xs"
                          required
                        />
                      </div>

                      {priceInputMode === "unit" ? (
                        <div className="space-y-1.5">
                          <Label className="technical-label">Buy Price ({currencySymbol}) *</Label>
                          <Input
                            type="number"
                            step="any"
                            placeholder="130.33"
                            value={formData.buy_price}
                            onChange={(e) => {
                              const bVal = e.target.value;
                              setFormData((prev) => ({ ...prev, buy_price: bVal, current_price: bVal }));
                              const q = parseFloat(formData.quantity);
                              const b = parseFloat(bVal);
                              if (!isNaN(q) && !isNaN(b) && q > 0 && b > 0) {
                                setTotalSpentInput((q * b).toFixed(2));
                              }
                            }}
                            className="rounded-none h-10 sm:h-9 text-base sm:text-xs"
                            required
                          />
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <Label className="technical-label">Total Spent ({currencySymbol}) *</Label>
                          <Input
                            type="number"
                            step="any"
                            placeholder="10.00"
                            value={totalSpentInput}
                            onChange={(e) => {
                              const totVal = e.target.value;
                              setTotalSpentInput(totVal);
                              const tot = parseFloat(totVal);
                              const q = parseFloat(formData.quantity);
                              if (!isNaN(tot) && !isNaN(q) && q > 0) {
                                const unitP = (tot / q).toFixed(4);
                                setFormData((prev) => ({ ...prev, buy_price: unitP, current_price: unitP }));
                              }
                            }}
                            className="rounded-none h-10 sm:h-9 text-base sm:text-xs font-bold text-foreground"
                            required
                          />
                        </div>
                      )}
                    </div>

                    {/* Dynamic Calculation Helper Banner */}
                    <div className="p-2.5 bg-secondary/30 border border-border text-[10px] font-mono flex items-center justify-between">
                      <span className="text-muted-foreground">
                        {priceInputMode === "total" ? "Calculated Share Price:" : "Total Position Cost:"}
                      </span>
                      <span className="font-bold text-foreground">
                        {priceInputMode === "total"
                          ? formData.buy_price && !isNaN(parseFloat(formData.buy_price))
                            ? `${currencySymbol}${parseFloat(formData.buy_price).toFixed(2)} / share`
                            : "—"
                          : formData.quantity && formData.buy_price
                            ? `${currencySymbol}${(parseFloat(formData.quantity) * parseFloat(formData.buy_price)).toFixed(2)}`
                            : "—"}
                      </span>
                    </div>

                    {/* Quick Quantity Step Buttons */}
                    <div className="space-y-2 pt-1.5">
                      <Label className="technical-label block">Quick Quantity Adjust</Label>
                      <div className="grid grid-cols-6 gap-1.5">
                        {[-5, -2, -1, 1, 2, 5].map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() => handleStepQuantity(delta)}
                            className="py-1.5 text-[10px] font-mono font-bold uppercase border border-border/80 bg-secondary/30 hover:bg-secondary hover:border-foreground/50 text-foreground transition-all rounded-none cursor-pointer text-center select-none active:scale-95"
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </form>
              </div>

              {/* Pinned Bottom Footer - ALWAYS DOCKED SOLIDLY TO BOTTOM */}
              <div className="mt-auto shrink-0 w-full px-5 py-3.5 pb-6 border-t border-border bg-[#09090b] grid grid-cols-2 gap-3 z-30">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddModalOpen(false)}
                  className="w-full rounded-none h-11 font-mono text-[10px] uppercase tracking-widest border-border cursor-pointer"
                >
                  CANCEL
                </Button>
                <Button
                  type="submit"
                  form="portfolio-asset-form"
                  onClick={(e) => {
                    const form = document.getElementById("portfolio-asset-form") as HTMLFormElement;
                    if (form && !form.checkValidity()) {
                      form.reportValidity();
                      return;
                    }
                    handleFormSubmit(e);
                  }}
                  disabled={formSubmitting}
                  className="w-full rounded-none h-11 font-mono text-[10px] uppercase tracking-widest font-bold bg-foreground text-background hover:bg-foreground/80 cursor-pointer active:scale-95 transition-all"
                >
                  {formSubmitting ? "SAVING..." : editingAsset ? "SAVE CHANGES" : "ADD POSITION"}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    )}

      {/* Manual Invested Capital Override Drawer */}
      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {isInvestedDrawerOpen && (
            <motion.div
              key="invested-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsInvestedDrawerOpen(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100010] flex items-end sm:items-center justify-center p-0 sm:p-4"
            >
              <motion.div
                key="invested-drawer-container"
                onClick={(e) => e.stopPropagation()}
                initial={{ y: "100%", opacity: 0.95 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: "100%", opacity: 0 }}
                transition={{ type: "spring", damping: 25, stiffness: 300 }}
                drag="y"
                dragListener={false}
                dragControls={investedDragControls}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0, bottom: 0.6 }}
                onDragEnd={(_, info) => {
                  if (info.offset.y > 80 || info.velocity.y > 250) {
                    setIsInvestedDrawerOpen(false);
                  }
                }}
                className="w-full max-w-lg bg-[#09090b] border-t sm:border border-border text-foreground shadow-2xl flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl max-h-[85vh] justify-between z-[100010]"
              >
                {/* Top Drag Handle */}
                <div 
                  onPointerDown={(e) => investedDragControls.start(e)}
                  className="w-full flex justify-center py-2.5 cursor-grab active:cursor-grabbing border-b border-border/40 select-none shrink-0 bg-secondary/10 hover:bg-secondary/20 transition-colors touch-none"
                >
                  <div className="w-12 h-1 bg-muted-foreground/40 rounded-full" />
                </div>

                {/* Drawer Header */}
                <div 
                  onPointerDown={(e) => investedDragControls.start(e)}
                  className="px-5 py-3 border-b border-border flex items-center justify-between bg-card/40 shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
                >
                  <div>
                    <h3 className="text-xs uppercase tracking-widest font-mono font-bold flex items-center gap-2">
                      <Wallet className="h-3.5 w-3.5 text-muted-foreground" />
                      INVESTED CAPITAL OVERRIDE
                    </h3>
                    <p className="text-[10px] text-muted-foreground uppercase font-mono mt-0.5">
                      Set lifetime net deposited cash to track true portfolio P&L
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsInvestedDrawerOpen(false)}
                    className="p-1.5 hover:bg-secondary border border-transparent hover:border-border transition-all cursor-pointer rounded"
                  >
                    <X className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" />
                  </button>
                </div>

                {/* Drawer Body Content */}
                <div className="p-5 space-y-4 overflow-y-auto overscroll-contain">
                  <div className="p-3 bg-secondary/20 border border-border/60 text-muted-foreground space-y-1">
                    <div className="text-[10px] uppercase font-mono font-bold text-foreground flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5 text-muted-foreground" />
                      HOW IT WORKS
                    </div>
                    <p className="text-[11px] leading-relaxed font-sans text-muted-foreground">
                      Auto-calculation only tracks current active positions ({formatCurrency(metrics.calculatedInvested)}). If you deposited a specific total (like {currencySymbol}150) or have gifted shares, set your exact deposit here to track true P&L.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">
                      LIFETIME NET DEPOSITED CASH ({currencySymbol})
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-muted-foreground font-bold">
                        {currencySymbol}
                      </span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder=""
                        value={investedInputStr}
                        onChange={(e) => setInvestedInputStr(e.target.value)}
                        className="pl-8 h-11 text-base font-mono font-bold bg-card border-border rounded-none"
                      />
                    </div>
                  </div>

                  {/* Preset quick buttons - single line row */}
                  <div className="flex items-center gap-1.5 pt-1 overflow-x-auto no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setInvestedInputStr(metrics.calculatedInvested.toFixed(2))}
                      className="px-2.5 py-1.5 text-[9px] font-mono uppercase border border-border bg-card hover:bg-secondary transition-colors cursor-pointer text-muted-foreground hover:text-foreground shrink-0 select-none active:scale-95"
                    >
                      Use Calculated: {formatCurrency(metrics.calculatedInvested)}
                    </button>
                    {[100, 500, 1000].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => {
                          const current = parseFloat(investedInputStr) || 0;
                          const next = Math.max(0, current + delta);
                          setInvestedInputStr(next.toFixed(2));
                        }}
                        className="px-2.5 py-1.5 text-[9px] font-mono uppercase border border-border bg-card hover:bg-secondary transition-colors cursor-pointer text-muted-foreground hover:text-foreground shrink-0 select-none active:scale-95"
                      >
                        +{delta}
                      </button>
                    ))}
                  </div>

                  {/* Real-Time Preview */}
                  {investedInputStr.trim() !== "" && !isNaN(parseFloat(investedInputStr)) && (
                    <div className="p-3 border border-border/80 bg-card/60 space-y-2 font-mono">
                      <span className="text-[9px] uppercase tracking-widest text-muted-foreground block border-b border-border/40 pb-1">
                        P&L IMPACT PREVIEW
                      </span>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-[9px] text-muted-foreground block">PORTFOLIO VALUE</span>
                          <span className="font-bold text-foreground">{formatCurrency(metrics.totalValuation)}</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-muted-foreground block">INVESTED CAPITAL</span>
                          <span className="font-bold text-foreground">{formatCurrency(parseFloat(investedInputStr) || 0)}</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-muted-foreground block">NET GAIN / LOSS</span>
                          <span className={cn("font-bold", (metrics.totalValuation - (parseFloat(investedInputStr) || 0)) >= 0 ? "text-emerald-500" : "text-rose-500")}>
                            {(metrics.totalValuation - (parseFloat(investedInputStr) || 0)) >= 0 ? "+" : ""}
                            {formatCurrency(metrics.totalValuation - (parseFloat(investedInputStr) || 0))}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-muted-foreground block">ALL-TIME RETURN</span>
                          <span className={cn("font-bold", (metrics.totalValuation - (parseFloat(investedInputStr) || 0)) >= 0 ? "text-emerald-500" : "text-rose-500")}>
                            {(parseFloat(investedInputStr) || 0) > 0 
                              ? `${((metrics.totalValuation - (parseFloat(investedInputStr) || 0)) / (parseFloat(investedInputStr) || 1) * 100).toFixed(2)}%`
                              : "0.00%"}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Buttons */}
                <div className="mt-auto shrink-0 w-full px-5 py-3.5 pb-6 border-t border-border bg-[#09090b] grid grid-cols-2 gap-3 z-30">
                  {metrics.isManualInvested ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleSaveCustomInvested(null)}
                      className="w-full rounded-none h-11 font-mono text-[10px] uppercase tracking-widest border-border cursor-pointer flex items-center justify-center gap-1.5 hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
                    >
                      <RotateCcw className="h-3 w-3" />
                      RESET TO AUTO
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setIsInvestedDrawerOpen(false)}
                      className="w-full rounded-none h-11 font-mono text-[10px] uppercase tracking-widest border-border cursor-pointer"
                    >
                      CANCEL
                    </Button>
                  )}
                  <Button
                    type="button"
                    onClick={() => {
                      const num = parseFloat(investedInputStr);
                      if (isNaN(num) || num < 0) {
                        toast.error("Please enter a valid positive number for invested capital.");
                        return;
                      }
                      handleSaveCustomInvested(num);
                    }}
                    className="w-full rounded-none h-11 font-mono text-[10px] uppercase tracking-widest font-bold bg-foreground text-background hover:bg-foreground/80 cursor-pointer active:scale-95 transition-all"
                  >
                    SAVE CAPITAL
                  </Button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Deletion Confirmation Dialog matching /expenses */}
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="bg-card border border-border rounded-none p-6 font-mono text-xs w-[90vw] max-w-sm">
          <DialogHeader className="border-b border-border pb-4 mb-4">
            <DialogTitle className="text-xs uppercase tracking-widest font-mono flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-4 w-4" /> Deletion Warning
            </DialogTitle>
            <DialogDescription className="text-[9px] uppercase font-mono tracking-wider opacity-60 text-muted-foreground mt-1">
              Confirm permanent database removal
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <p className="text-[11px] leading-relaxed text-muted-foreground uppercase">
              Are you sure you want to permanently delete this asset position? This action is irreversible and will update portfolio valuations.
            </p>

            <div className="flex gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => setDeleteConfirmOpen(false)}
                className="flex-1 rounded-none h-10 font-mono text-[9px] uppercase tracking-widest font-bold border border-border hover:bg-secondary transition-colors cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (deleteTargetId) {
                    const targetId = deleteTargetId;
                    setDeleteConfirmOpen(false);
                    setDeleteTargetId(null);
                    handleDeleteAsset(targetId);
                  }
                }}
                className="flex-1 rounded-none h-10 font-mono text-[9px] uppercase tracking-widest font-bold bg-destructive text-white hover:bg-destructive/80 transition-colors cursor-pointer"
              >
                Confirm Delete
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      </div>

      {/* 5. Mobile Sticky Cycle Bottom Navigation Bar */}
      {cycles.length > 0 && (
        <CycleMobileBar
          cycles={cycles}
          currentCycleId={selectedCycleId}
          route="/portfolio"
          onCycleChange={handleCycleSelect}
        />
      )}
    </SwipeCycleWrapper>

    {/* Floating Action Button (FAB) matching Ledger floating style */}
    <button
      type="button"
      onClick={handleOpenAddModal}
      className="fixed bottom-[108px] md:bottom-8 right-4 md:right-8 z-50 h-12 w-12 rounded-xl bg-white text-black font-extrabold shadow-2xl flex items-center justify-center hover:bg-gray-100 border border-white/20 cursor-pointer select-none transition-all active:scale-95"
      aria-label="Add asset manual entry"
    >
      <Plus className="h-6 w-6 stroke-[3]" />
    </button>
  </>
  );
}
