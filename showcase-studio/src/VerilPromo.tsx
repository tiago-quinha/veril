import React from "react";
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { COLORS, SNAP_EASE, VERIL_EASE, clampInterpolate } from "./lib/motion";

export interface VerilPromoProps {
  aspect?: "16x9" | "9x16";
}

const FONT_SANS = "'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif";
const FONT_MONO = "'JetBrains Mono', 'Cascadia Code', Consolas, monospace";

/** Smooth 20-frame (0.33s) obsidian dip-dissolve wrapper for calm Apple-keynote pacing */
const ActEnvelope: React.FC<{
  duration: number;
  fadeIn?: boolean;
  fadeOut?: boolean;
  children: React.ReactNode;
}> = ({ duration, fadeIn = true, fadeOut = true, children }) => {
  const frame = useCurrentFrame();
  const inAlpha = fadeIn ? clampInterpolate(frame, [0, 20], [0, 1], VERIL_EASE) : 1;
  const outAlpha = fadeOut ? clampInterpolate(frame, [duration - 22, duration], [1, 0], VERIL_EASE) : 1;
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg, opacity: Math.min(inAlpha, outAlpha) }}>
      {children}
    </AbsoluteFill>
  );
};

/* ============================================================================
 * ACT 1 (390f = 6.5s): Bank Login Ambush -> 45° Laser Cut -> Live Capture
 * ========================================================================== */
const Act1Capture: React.FC<{ aspect: "16x9" | "9x16" }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isVert = aspect === "9x16";

  // Calm 1.0s hold on bank modal -> 45° laser cut f60..f95 -> halves shear & dissolve f95..f142
  const laserProg = clampInterpolate(frame, [60, 94], [0, 1], SNAP_EASE);
  const shear = clampInterpolate(frame, [90, 134], [0, 1], VERIL_EASE);
  const modalOpacity = clampInterpolate(frame, [110, 146], [1, 0], VERIL_EASE);

  // Clean Title + 1-line Human Subtitle enters calmly after laser cut (f126..f168)
  const titleIn = clampInterpolate(frame, [126, 168], [0, 1], VERIL_EASE);
  const subIn = clampInterpolate(frame, [146, 186], [0, 1], VERIL_EASE);

  // Floating OS payment notification lands cleanly at f252..f268 (synced to Blender recoil at f268!)
  const notifSpring = spring({ frame: Math.max(0, frame - 250), fps, config: { damping: 15, stiffness: 195, mass: 0.75 } });
  const notifFade = frame >= 250 ? Math.min(1, (frame - 250) / 10) : 0;

  return (
    <ActEnvelope duration={390} fadeIn={false} fadeOut={true}>
      <OffthreadVideo
        src={staticFile(`blender_passes/pass1_capture_${aspect}.mp4`)}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(0.35px) contrast(1.02)" }}
      />

      {/* Frame-1 Bank Login Ambush sheared clean at 45° by 1px Emerald Laser */}
      {modalOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: modalOpacity,
            zIndex: 25,
          }}
        >
          <div style={{ position: "relative", width: isVert ? 780 : 660, height: 280 }}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                clipPath: "polygon(0 0, 100% 0, 100% 18%, 22% 100%, 0 100%)",
                transform: `translate(${-shear * 42}px, ${-shear * 26}px) rotate(${-shear * 2.5}deg)`,
                background: "rgba(22,22,28,0.94)",
                border: "1px solid rgba(255,255,255,0.14)",
                borderRadius: 20,
                padding: 36,
                boxShadow: "0 34px 80px rgba(0,0,0,0.85)",
              }}
            >
              <div style={{ fontFamily: FONT_SANS, fontSize: 24, fontWeight: 700, color: "#E4E4E7" }}>
                Sign in to your bank to continue
              </div>
              <div
                style={{
                  marginTop: 24,
                  height: 52,
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.1)",
                  display: "flex",
                  alignItems: "center",
                  padding: "0 18px",
                  fontFamily: FONT_MONO,
                  fontSize: 16,
                  color: "#71717A",
                }}
              >
                Online Banking ID · 894102••••
              </div>
            </div>

            <div
              style={{
                position: "absolute",
                inset: 0,
                clipPath: "polygon(100% 22%, 100% 100%, 26% 100%)",
                transform: `translate(${shear * 44}px, ${shear * 34}px) rotate(${shear * 3}deg)`,
                background: "rgba(22,22,28,0.88)",
                border: "1px solid rgba(255,255,255,0.12)",
                borderRadius: 20,
                padding: 36,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  bottom: 32,
                  right: 34,
                  background: "#3F3F46",
                  color: "#E4E4E7",
                  padding: "13px 26px",
                  borderRadius: 10,
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  fontWeight: 700,
                }}
              >
                ENTER PASSWORD &amp; 2FA →
              </div>
            </div>

            {laserProg > 0 && (
              <svg viewBox="0 0 660 280" width="100%" height="100%" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
                <line
                  x1={120}
                  y1={290}
                  x2={120 + (675 - 120) * laserProg}
                  y2={290 + (34 - 290) * laserProg}
                  stroke={COLORS.emerald}
                  strokeWidth={2.8}
                  style={{ filter: "drop-shadow(0 0 10px rgba(16,185,129,0.92))" }}
                />
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Clean Title + 1-Line Human Subtitle (Zero Top/Bottom Chrome!) */}
      <div
        style={{
          position: "absolute",
          left: isVert ? 72 : 96,
          top: isVert ? 102 : 340,
          width: isVert ? 936 : 660,
          opacity: titleIn,
          transform: `translateY(${(1 - titleIn) * 28}px)`,
          zIndex: 30,
        }}
      >
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: isVert ? 82 : 76,
            fontWeight: 800,
            lineHeight: 0.99,
            letterSpacing: "-0.045em",
            color: COLORS.text,
          }}
        >
          Keep your<br />
          <span style={{ color: "#71717A" }}>bank password.</span>
        </div>
        <div
          style={{
            marginTop: 22,
            fontFamily: FONT_SANS,
            fontSize: isVert ? 27 : 23,
            lineHeight: 1.45,
            color: COLORS.muted,
            maxWidth: isVert ? 860 : 540,
            opacity: subIn,
            transform: `translateY(${(1 - subIn) * 16}px)`,
          }}
        >
          Payment alerts turn into clean expenses automatically. Zero bank logins.
        </div>
      </div>

      {/* Floating OS Payment Notification landing onto Blender iPhone at f268 */}
      {notifFade > 0 && (
        <div
          style={{
            position: "absolute",
            left: isVert ? 165 : 880,
            top: isVert ? 430 : 120,
            width: isVert ? 750 : 420,
            padding: isVert ? "20px 26px" : "16px 20px",
            borderRadius: 20,
            background: "rgba(18,18,24,0.96)",
            border: "1px solid rgba(255,255,255,0.18)",
            boxShadow: "0 30px 65px rgba(0,0,0,0.9), inset 0 1px 0 rgba(255,255,255,0.14)",
            display: "flex",
            alignItems: "center",
            gap: 16,
            opacity: notifFade,
            transform: `translateY(${(1 - notifSpring) * -80}px) scale(${0.92 + notifSpring * 0.08})`,
            zIndex: 35,
          }}
        >
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              background: COLORS.emerald,
              color: "#050507",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: FONT_MONO,
              fontWeight: 900,
              fontSize: 21,
              flexShrink: 0,
            }}
          >
            €
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontFamily: FONT_SANS, fontWeight: 700, fontSize: 17, color: "#FAFAFA" }}>Payment Captured</span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: COLORS.emerald }}>now</span>
            </div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 16, color: COLORS.muted, marginTop: 3 }}>
              Lidl · Groceries · <strong style={{ color: "#FAFAFA" }}>−€14.80</strong>
            </div>
          </div>
        </div>
      )}
    </ActEnvelope>
  );
};

/* ============================================================================
 * ACT 2 (630f = 10.5s): Payday Cycle Engine + Optical Macro Dolly on Console
 * ========================================================================== */
const Act2Dashboard: React.FC<{ aspect: "16x9" | "9x16" }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const isVert = aspect === "9x16";

  const copyIn = clampInterpolate(frame, [12, 48], [0, 1], VERIL_EASE);
  // STRICT ZERO-OVERLAP RULE: Fade headline to EXACT 0.0 BEFORE optical macro zoom starts at f402!
  const copyOutBeforeMacro = clampInterpolate(frame, [374, 398], [1, 0], VERIL_EASE);
  const copyAlpha = Math.min(copyIn, copyOutBeforeMacro);

  // Subtle clean caption ONLY during the settled macro hold (f475..f588), placed strictly in clear negative space
  const macroIn = clampInterpolate(frame, [475, 505], [0, 1], VERIL_EASE);
  const macroOut = clampInterpolate(frame, [575, 598], [1, 0], VERIL_EASE);
  const macroAlpha = Math.min(macroIn, macroOut);

  return (
    <ActEnvelope duration={630}>
      <OffthreadVideo
        src={staticFile(`blender_passes/pass2_dashboard_${aspect}.mp4`)}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(0.35px) contrast(1.02)" }}
      />

      {/* Clean Title + 1-Line Human Subtitle (Zero dev jargon, Day\u00A01. non-breaking!) */}
      {copyAlpha > 0.005 && (
        <div
          style={{
            position: "absolute",
            left: isVert ? 72 : 96,
            top: isVert ? 92 : 300,
            width: isVert ? 936 : 640,
            opacity: copyAlpha,
            transform: `translateY(${(1 - copyIn) * 24}px)`,
            zIndex: 30,
          }}
        >
          <div
            style={{
              fontFamily: FONT_SANS,
              fontSize: isVert ? 68 : 66,
              fontWeight: 800,
              lineHeight: 1.0,
              letterSpacing: "-0.045em",
              color: COLORS.text,
            }}
          >
            <span style={{ color: "#71717A" }}>Your bank thinks it's the 25th.</span>
            <br />
            Your wallet knows it's Day{"\u00A0"}1.
          </div>
          <div
            style={{
              marginTop: 22,
              fontFamily: FONT_SANS,
              fontSize: isVert ? 26 : 22,
              lineHeight: 1.45,
              color: COLORS.muted,
              maxWidth: isVert ? 860 : 540,
            }}
          >
            Every chart, safe daily burn, and upcoming bill aligns to your paycheck cycle.
          </div>
        </div>
      )}

      {/* Clean Macro Hold Caption (Full symmetric width in 9:16, crisp bottom-left in 16:9) */}
      {macroAlpha > 0.01 && (
        <div
          style={{
            position: "absolute",
            left: isVert ? 72 : 96,
            right: isVert ? 72 : undefined,
            bottom: isVert ? 156 : 120,
            padding: isVert ? "26px 34px" : "20px 28px",
            borderRadius: 18,
            background: "rgba(12,12,16,0.92)",
            border: "1px solid rgba(16,185,129,0.42)",
            boxShadow: "0 28px 64px rgba(0,0,0,0.88)",
            textAlign: isVert ? "center" : "left",
            opacity: macroAlpha,
            transform: `translateY(${(1 - macroAlpha) * 18}px)`,
            zIndex: 35,
          }}
        >
          <div style={{ fontFamily: FONT_SANS, fontSize: isVert ? 34 : 24, fontWeight: 800, letterSpacing: "-0.03em", color: COLORS.text }}>
            Switch cycles in one thumb.
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: isVert ? 21 : 15, color: COLORS.muted, marginTop: 8 }}>
            Your active cycle bar fuses cleanly into navigation.
          </div>
        </div>
      )}
    </ActEnvelope>
  );
};

/* ============================================================================
 * ACT 3 (420f = 7.0s): Tight Optical Close-Up on Real What-If Slider (Zero Duplicate Box!)
 * ========================================================================== */
const Act3WhatIf: React.FC<{ aspect: "16x9" | "9x16" }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const isVert = aspect === "9x16";

  const copyIn = clampInterpolate(frame, [10, 44], [0, 1], VERIL_EASE);

  // Clean deadpan human caption synced strictly to settled holds (no duplicate numbers!)
  const clearsIn = clampInterpolate(frame, [145, 168], [0, 1], VERIL_EASE);
  const clearsOut = clampInterpolate(frame, [242, 260], [1, 0], VERIL_EASE);
  const clearsAlpha = Math.min(clearsIn, clearsOut);

  const badIn = clampInterpolate(frame, [332, 354], [0, 1], VERIL_EASE);

  return (
    <ActEnvelope duration={420}>
      <OffthreadVideo
        src={staticFile(`blender_passes/pass3_whatif_${aspect}.mp4`)}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(0.35px) contrast(1.02)" }}
      />

      {/* Clean Title + 1-Line Human Subtitle (Direct impulse buy copy, ZERO duplicate numeric box!) */}
      <div
        style={{
          position: "absolute",
          right: isVert ? 72 : 96,
          left: isVert ? 72 : undefined,
          top: isVert ? 96 : 310,
          width: isVert ? 936 : 640,
          opacity: copyIn,
          transform: `translateY(${(1 - copyIn) * 24}px)`,
          zIndex: 30,
        }}
      >
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: isVert ? 74 : 68,
            fontWeight: 800,
            lineHeight: 0.99,
            letterSpacing: "-0.045em",
            color: COLORS.text,
          }}
        >
          Test impulse buys <span style={{ color: COLORS.amber }}>before you tap.</span>
        </div>
        <div
          style={{
            marginTop: 22,
            fontFamily: FONT_SANS,
            fontSize: isVert ? 26 : 22,
            lineHeight: 1.45,
            color: COLORS.muted,
            maxWidth: isVert ? 860 : 540,
          }}
        >
          See how a big purchase hits your runway before you spend a cent.
        </div>

        {/* Minimal deadpan verdict pill appearing ONLY during settled holds */}
        <div style={{ marginTop: 28, height: 48, position: "relative" }}>
          {clearsAlpha > 0.01 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                opacity: clearsAlpha,
                transform: `translateY(${(1 - clearsAlpha) * 10}px)`,
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 18px",
                borderRadius: 10,
                background: "rgba(245,158,11,0.12)",
                border: "1px solid rgba(245,158,11,0.4)",
                fontFamily: FONT_SANS,
                fontSize: isVert ? 22 : 19,
                fontWeight: 700,
                color: COLORS.amber,
              }}
            >
              Still clears rent.
            </div>
          )}
          {badIn > 0.01 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                opacity: badIn,
                transform: `translateY(${(1 - badIn) * 10}px)`,
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 18px",
                borderRadius: 10,
                background: "rgba(225,29,72,0.14)",
                border: "1px solid rgba(225,29,72,0.45)",
                fontFamily: FONT_SANS,
                fontSize: isVert ? 22 : 19,
                fontWeight: 700,
                color: "#FB7185",
              }}
            >
              Bad idea.
            </div>
          )}
        </div>
      </div>
    </ActEnvelope>
  );
};

/* ============================================================================
 * ACT 4 (390f = 6.5s): Dominant Foreground Radar Phone + Recessed Flanking Depth
 * ========================================================================== */
const Act4Radar: React.FC<{ aspect: "16x9" | "9x16" }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const isVert = aspect === "9x16";

  const headIn = clampInterpolate(frame, [10, 44], [0, 1], VERIL_EASE);
  const chipPop = spring({ frame: Math.max(0, frame - 105), fps, config: { damping: 15, stiffness: 185, mass: 0.78 } });
  const chipFade = frame >= 105 ? Math.min(1, (frame - 105) / 12) : 0;

  return (
    <ActEnvelope duration={390}>
      <OffthreadVideo
        src={staticFile(`blender_passes/pass4_bento_triad_${aspect}.mp4`)}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(0.35px) contrast(1.02)" }}
      />

      {/* Clean Centered Headline + 1-Line Human Subtitle */}
      <div
        style={{
          position: "absolute",
          top: isVert ? 92 : 48,
          left: 64,
          right: 64,
          textAlign: "center",
          opacity: headIn,
          transform: `translateY(${(1 - headIn) * 20}px)`,
          zIndex: 30,
        }}
      >
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: isVert ? 64 : 52,
            fontWeight: 800,
            letterSpacing: "-0.042em",
            lineHeight: 1.02,
            color: COLORS.text,
          }}
        >
          Assets, debt &amp; silent hikes. <span style={{ color: "#71717A" }}>One sheet.</span>
        </div>
        <div
          style={{
            marginTop: 14,
            fontFamily: FONT_SANS,
            fontSize: isVert ? 24 : 19,
            color: COLORS.muted,
          }}
        >
          Track real net worth and catch recurring price jumps before they add up.
        </div>
      </div>

      {/* Single Popped Forensic Receipt Chip */}
      {chipFade > 0 && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: isVert ? 102 : 46,
            transform: `translateX(-50%) translateY(${(1 - chipPop) * 30}px) scale(${0.92 + chipPop * 0.08})`,
            opacity: chipFade,
            padding: isVert ? "18px 28px" : "15px 24px",
            borderRadius: 16,
            background: "rgba(15,15,20,0.96)",
            border: "1px solid rgba(225,29,72,0.55)",
            boxShadow: "0 28px 65px rgba(0,0,0,0.92)",
            display: "flex",
            alignItems: "center",
            gap: 18,
            zIndex: 35,
            whiteSpace: "nowrap",
          }}
        >
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: isVert ? 14 : 12,
              fontWeight: 800,
              letterSpacing: "0.14em",
              color: "#FB7185",
              background: "rgba(225,29,72,0.16)",
              border: "1px solid rgba(225,29,72,0.45)",
              padding: "5px 11px",
              borderRadius: 6,
            }}
          >
            PRICE JUMP +9.1%
          </span>
          <span style={{ fontFamily: FONT_MONO, fontSize: isVert ? 20 : 17, fontWeight: 700, color: COLORS.text }}>
            SPOTIFY · <span style={{ color: "#71717A", textDecoration: "line-through" }}>€10.99</span> → €11.99/MO
          </span>
        </div>
      )}
    </ActEnvelope>
  );
};

/* ============================================================================
 * ACT 5 (330f = 5.5s): 3D CNC V-Prism Lock (f108) + Locked Emerald VERIL. Finale
 * ========================================================================== */
const Act5Finale: React.FC<{ aspect: "16x9" | "9x16" }> = ({ aspect }) => {
  const frame = useCurrentFrame();
  const isVert = aspect === "9x16";

  // Reveals cleanly RIGHT after CNC facets lock at frame 108!
  const brandIn = clampInterpolate(frame, [110, 152], [0, 1], VERIL_EASE);
  const tagIn = clampInterpolate(frame, [142, 184], [0, 1], VERIL_EASE);
  const urlIn = clampInterpolate(frame, [172, 214], [0, 1], VERIL_EASE);

  return (
    <ActEnvelope duration={330} fadeIn={true} fadeOut={true}>
      <OffthreadVideo
        src={staticFile(`blender_passes/pass5_vprism_lock_${aspect}.mp4`)}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: "blur(0.35px) contrast(1.02)" }}
      />

      <div
        style={{
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
          bottom: isVert ? 500 : 292,
          width: `${brandIn * (isVert ? 640 : 500)}px`,
          height: 1,
          background: "linear-gradient(90deg, transparent, #10B981, transparent)",
          opacity: brandIn * 0.78,
        }}
      />

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: isVert ? 220 : 108,
          textAlign: "center",
          zIndex: 30,
        }}
      >
        {/* Brand mark ALWAYS locked to #10B981 emerald */}
        <div
          style={{
            fontFamily: FONT_SANS,
            fontSize: isVert ? 98 : 80,
            fontWeight: 900,
            letterSpacing: "-0.055em",
            color: "#FAFAFA",
            opacity: brandIn,
            transform: `translateY(${(1 - brandIn) * 24}px)`,
            display: "inline-flex",
            alignItems: "baseline",
          }}
        >
          VERIL
          <span
            style={{
              width: isVert ? 16 : 13,
              height: isVert ? 16 : 13,
              borderRadius: 2,
              backgroundColor: COLORS.emerald,
              marginLeft: 5,
              display: "inline-block",
            }}
          />
        </div>

        <div
          style={{
            marginTop: 16,
            fontFamily: FONT_SANS,
            fontSize: isVert ? 32 : 25,
            fontWeight: 500,
            color: COLORS.muted,
            opacity: tagIn,
            transform: `translateY(${(1 - tagIn) * 16}px)`,
          }}
        >
          No 84/100 scores. <span style={{ color: COLORS.text, fontWeight: 700 }}>Just your actual runway.</span>
        </div>

        <div
          style={{
            marginTop: 24,
            fontFamily: FONT_MONO,
            fontSize: isVert ? 18 : 14,
            letterSpacing: "0.22em",
            color: COLORS.emerald,
            opacity: urlIn,
          }}
        >
          VERIL.MONEY · WEB &amp; ANDROID
        </div>
      </div>
    </ActEnvelope>
  );
};

/* ============================================================================
 * MASTER 36.0s (2,160 FRAMES @ 60FPS) "CALM PRECISION" v2 COMPOSITION
 * ========================================================================== */
export const VerilPromo: React.FC<VerilPromoProps> = ({ aspect = "16x9" }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.bg }}>
      <Audio src={staticFile("audio/veril_master_sfx.wav")} />

      <Sequence from={0} durationInFrames={390}>
        <Act1Capture aspect={aspect} />
      </Sequence>

      <Sequence from={390} durationInFrames={630}>
        <Act2Dashboard aspect={aspect} />
      </Sequence>

      <Sequence from={1020} durationInFrames={420}>
        <Act3WhatIf aspect={aspect} />
      </Sequence>

      <Sequence from={1440} durationInFrames={390}>
        <Act4Radar aspect={aspect} />
      </Sequence>

      <Sequence from={1830} durationInFrames={330}>
        <Act5Finale aspect={aspect} />
      </Sequence>
    </AbsoluteFill>
  );
};
