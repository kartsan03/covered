// From ObsidianUI (MIT, see THIRD_PARTY_NOTICES.md), src/lib/utils.ts at 36313f85a6c1; TypeScript types removed, imports made relative.
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
