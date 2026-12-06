"use client";
// From ObsidianUI (MIT, see THIRD_PARTY_NOTICES.md), src/components/site/mode-toggle.tsx at 36313f85a6c1; TypeScript types removed, imports made relative.
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "./button.jsx";
export function ModeToggle() {
  const {
    setTheme,
    resolvedTheme
  } = useTheme();
  return <Button variant="ghost" size="icon" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} className="site-theme-toggle" aria-label="Toggle color theme">
            <Moon className="site-theme-moon" aria-hidden="true" />
            <Sun className="site-theme-sun" aria-hidden="true" />
        </Button>;
}
