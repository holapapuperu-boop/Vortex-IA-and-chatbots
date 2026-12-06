export default function PortalLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-8 animate-pulse">
      <div className="flex items-end justify-between">
        <div className="space-y-2">
          <div className="h-7 w-52 rounded-lg bg-white/[0.06]" />
          <div className="h-4 w-72 rounded-md bg-white/[0.04]" />
        </div>
        <div className="h-9 w-32 rounded-lg bg-white/[0.06]" />
      </div>

      <div className="h-14 rounded-xl border border-white/[0.06] bg-[#111113]" />

      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-44 rounded-xl border border-white/[0.06] bg-[#111113]" />
          <div className="h-44 rounded-xl border border-white/[0.06] bg-[#111113]" />
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="h-28 rounded-xl border border-white/[0.06] bg-[#111113]" />
          <div className="h-28 rounded-xl border border-white/[0.06] bg-[#111113]" />
          <div className="h-28 rounded-xl border border-white/[0.06] bg-[#111113]" />
          <div className="h-28 rounded-xl border border-white/[0.06] bg-[#111113]" />
        </div>
      </div>

      <div className="h-80 rounded-xl border border-white/[0.06] bg-[#111113]" />
    </div>
  )
}
