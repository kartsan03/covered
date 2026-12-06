"use client";
// From ObsidianUI (MIT, see THIRD_PARTY_NOTICES.md), src/components/providers/theme-provider.tsx at 36313f85a6c1; TypeScript types removed, imports made relative.
import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { MotionConfig } from "motion/react";
export function ThemeProvider({
  children,
  ...props
}) {
  return <NextThemesProvider {...props}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </NextThemesProvider>;
}
