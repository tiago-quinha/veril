import React from "react";
import { Composition } from "remotion";
import { VerilPromo } from "./VerilPromo";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="VerilPromo16x9"
        component={VerilPromo}
        durationInFrames={2160}
        fps={60}
        width={1920}
        height={1080}
        defaultProps={{ aspect: "16x9" as const }}
      />
      <Composition
        id="VerilReel9x16"
        component={VerilPromo}
        durationInFrames={2160}
        fps={60}
        width={1080}
        height={1920}
        defaultProps={{ aspect: "9x16" as const }}
      />
    </>
  );
};
