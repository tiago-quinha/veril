import React from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export type PageSkeletonVariant =
  | "dashboard"
  | "ledger"
  | "portfolio"
  | "radar"
  | "grid"
  | "memory"
  | "settings"

interface PageSkeletonProps {
  variant?: PageSkeletonVariant
}

function HeaderBone({ withAction = false }: { withAction?: boolean }) {
  return (
    <header className="flex items-end justify-between gap-3 border-b border-border/60 pb-3.5 md:pb-5">
      <div className="space-y-2">
        <Skeleton className="h-3 w-28 rounded-full" />
        <Skeleton className="h-8 md:h-10 w-44 md:w-56 rounded-lg" />
      </div>
      {withAction && <Skeleton className="h-9 w-24 md:w-32 rounded-lg shrink-0" />}
    </header>
  )
}

function ChartBone({ heightClass = "h-[240px] md:h-[320px]" }: { heightClass?: string }) {
  return (
    <div className="rounded-xl surface-instrument p-4 md:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-8 w-40 rounded-lg" />
        <Skeleton className="h-8 w-24 rounded-lg" />
      </div>
      <Skeleton className={cn("w-full rounded-xl", heightClass)} />
    </div>
  )
}

function MetricRowBone({ count = 3 }: { count?: 2 | 3 }) {
  return (
    <div className={cn("grid gap-3", count === 2 ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3")}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className={cn(
            "rounded-xl surface-instrument p-4 md:p-5 space-y-2.5",
            count === 3 && i === 0 && "col-span-2 md:col-span-1"
          )}
        >
          <Skeleton className="h-3 w-24 rounded-full" />
          <Skeleton className="h-7 w-32 rounded-lg" />
          <Skeleton className="h-2.5 w-20 rounded-full" />
        </div>
      ))}
    </div>
  )
}

function ListRowBones({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl surface-instrument p-3.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Skeleton className="h-9 w-9 rounded-lg shrink-0" />
            <div className="space-y-1.5 flex-1 min-w-0">
              <Skeleton className="h-3.5 w-32 sm:w-44 rounded-md" />
              <Skeleton className="h-2.5 w-20 rounded-full" />
            </div>
          </div>
          <Skeleton className="h-4 w-16 rounded-md shrink-0" />
        </div>
      ))}
    </div>
  )
}

export function PageSkeleton({ variant = "dashboard" }: PageSkeletonProps) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 pb-36 md:pb-8 w-full animate-fade-in"
    >
      {variant === "dashboard" && (
        <>
          <HeaderBone />

          {/* Liquidity/Burn toggle + view switcher */}
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-10 w-40 rounded-lg" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>

          {/* Safe Today / Daily Burn / Proj. Close strip */}
          <div className="grid grid-cols-3 divide-x divide-border/40 py-2.5 px-1 sm:px-4 rounded-[10px] surface-instrument">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex flex-col sm:flex-row items-center justify-center gap-1.5 px-1.5">
                <Skeleton className="h-2.5 w-14 rounded-full" />
                <Skeleton className="h-3 w-16 rounded-md" />
              </div>
            ))}
          </div>

          <div className="rounded-[10px] surface-instrument p-3 sm:p-6">
            <Skeleton className="h-[226px] md:h-[292px] w-full rounded-xl" />
          </div>

          {/* Liquidity position + inflow/outflow */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl surface-instrument p-4 md:p-5 space-y-3">
              <Skeleton className="h-3 w-32 rounded-full" />
              <Skeleton className="h-10 w-48 rounded-lg" />
              <Skeleton className="h-3 w-full rounded-full" />
              <Skeleton className="h-1.5 w-full rounded-full" />
            </div>
            <div className="lg:col-span-5 grid grid-cols-2 lg:grid-cols-1 gap-3.5 sm:gap-4">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="rounded-xl surface-instrument p-4 md:p-5 space-y-2.5">
                  <Skeleton className="h-3 w-20 rounded-full" />
                  <Skeleton className="h-7 w-28 rounded-lg" />
                  <Skeleton className="h-1 w-full rounded-full" />
                  <Skeleton className="h-2.5 w-24 rounded-full" />
                </div>
              ))}
            </div>
          </div>

          {/* Budget limits */}
          <div className="flex items-center justify-between border-b border-foreground/10 pb-3">
            <Skeleton className="h-3 w-28 rounded-full" />
            <Skeleton className="h-3 w-14 rounded-full" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-[10px] surface-instrument p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-3.5 w-24 rounded-md" />
                  <Skeleton className="h-3.5 w-16 rounded-md" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>

          <ListRowBones rows={4} />
        </>
      )}

      {variant === "ledger" && (
        <>
          <HeaderBone withAction />
          <MetricRowBone count={3} />
          <div className="flex items-center gap-2">
            <Skeleton className="h-9 flex-1 rounded-lg" />
            <Skeleton className="h-9 w-24 rounded-lg shrink-0" />
          </div>
          <ListRowBones rows={7} />
        </>
      )}

      {variant === "portfolio" && (
        <>
          <HeaderBone withAction />
          <ChartBone heightClass="h-[250px] md:h-[330px]" />
          <MetricRowBone count={3} />
          <ListRowBones rows={5} />
        </>
      )}

      {variant === "radar" && (
        <>
          <HeaderBone withAction />
          <MetricRowBone count={2} />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-20 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-20 rounded-full" />
          </div>
          <ListRowBones rows={5} />
        </>
      )}

      {variant === "grid" && (
        <>
          <HeaderBone withAction />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-xl surface-instrument p-4 md:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-4 w-28 rounded-md" />
                  <Skeleton className="h-5 w-14 rounded-full" />
                </div>
                <Skeleton className="h-7 w-24 rounded-lg" />
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === "memory" && (
        <>
          <HeaderBone />
          <div className="rounded-xl surface-instrument p-4 space-y-3">
            <Skeleton className="h-3.5 w-24 rounded-md" />
            <Skeleton className="h-20 w-full rounded-lg" />
            <div className="flex justify-end">
              <Skeleton className="h-9 w-20 rounded-lg" />
            </div>
          </div>
          <ListRowBones rows={4} />
        </>
      )}

      {variant === "settings" && (
        <>
          <HeaderBone />
          <div className="flex items-center gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-8 w-20 rounded-full" />
            ))}
          </div>
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-xl surface-instrument p-4 md:p-5 space-y-3">
                <Skeleton className="h-4 w-36 rounded-md" />
                <Skeleton className="h-10 w-full rounded-lg" />
                <Skeleton className="h-10 w-full rounded-lg" />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
