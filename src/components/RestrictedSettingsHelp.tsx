import { t as tr } from "@/lib/i18n"

/** Android 13 and later refuse notification access to apps installed outside the Play Store until this is allowed. */
export function RestrictedSettingsHelp() {
  return (
    <p className="text-[11px] text-muted-foreground leading-snug px-1">
      <strong className="text-foreground">{tr("Is Android blocking it?")}</strong>{" "}
      {tr("Try once. Then open the phone settings, Apps, Veril, tap the three dots at the top and choose Allow restricted settings. Come back here and try again.")}
    </p>
  )
}
