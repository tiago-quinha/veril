import { cn } from "@/lib/utils"

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg bg-foreground/[0.06] dark:bg-white/[0.05]",
        className
      )}
      {...props}
    >
      <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.8s_infinite_ease-in-out] bg-gradient-to-r from-transparent via-foreground/[0.08] dark:via-white/[0.07] to-transparent" />
    </div>
  )
}
