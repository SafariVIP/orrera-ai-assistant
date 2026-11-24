"use client";

import { Moon, Sun } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { useTheme } from "@/lib/theme/use-theme";

/** Icon swap is pure CSS (dark: variant), so there is no flash or hydration mismatch. */
export function ThemeToggle() {
  const { resolved, setTheme } = useTheme();
  return (
    <Tooltip label="Toggle theme">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Toggle light and dark theme"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setTheme(resolved === "dark" ? "light" : "dark", { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        }}
      >
        <Sun className="hidden dark:block" />
        <Moon className="dark:hidden" />
      </Button>
    </Tooltip>
  );
}
