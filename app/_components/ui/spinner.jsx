// From ObsidianUI (MIT, see THIRD_PARTY_NOTICES.md), src/components/ui/spinner.tsx at 36313f85a6c1; TypeScript types removed, imports made relative.
import { Loader2Icon } from "lucide-react";
import { cn } from "./utils.js";
function Spinner({
  className,
  ...props
}) {
  return <Loader2Icon role="status" aria-label="Loading" className={cn("size-4 animate-spin", className)} {...props} />;
}
export { Spinner };
