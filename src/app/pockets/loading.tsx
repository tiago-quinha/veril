import { Skeleton } from "@/components/ui/skeleton"

export default function PocketsLoading() {
  return (
    <div className="mx-auto max-w-[1500px] p-3.5 md:p-6 space-y-4 md:space-y-6 w-full pb-36 md:pb-8">
      <div className="border-b border-foreground/10 pb-3.5 md:pb-5 space-y-2.5">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-10 w-44" />
      </div>

      <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="p-3.5 sm:p-5 rounded-[12px] border border-border bg-card/40 space-y-2">
            <Skeleton className="h-2.5 w-14" />
            <Skeleton className="h-7 w-24" />
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="p-5 rounded-[12px] border border-border bg-card/40 space-y-4 min-h-[190px]">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-12" />
            </div>
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-2 w-full rounded-full" />
            <div className="grid grid-cols-3 gap-1.5 pt-2">
              <Skeleton className="h-7 w-full rounded-[7px]" />
              <Skeleton className="h-7 w-full rounded-[7px]" />
              <Skeleton className="h-7 w-full rounded-[7px]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
