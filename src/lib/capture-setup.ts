/** Whether the Android app still has to ask for notification access and the banks to follow. */
export function needsCaptureSetup(s: { androidApp: boolean; onboarded: boolean; isPro: boolean; isDemo: boolean; granted: boolean; alreadyAsked: boolean }) {
  return s.androidApp && s.onboarded && s.isPro && !s.isDemo && !s.granted && !s.alreadyAsked
}
