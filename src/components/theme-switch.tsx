import { useState } from "react";
import { Moon, Sun, Monitor, Check } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Button } from "@/components/ui/button";
import { themePreference, setTheme, type ThemePreference } from "@/lib/theme";
type Props = { /** Translates the labels, where the page has several languages. */ t?: (text: string) => string };
export default function ThemeSwitch({ t = (text) => text }: Props) {
  const [preference, setPreference] = useState(themePreference);
  const Icon =
    preference === "system" ? Monitor : preference === "dark" ? Moon : Sun;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("Appearance")}
          title={t("Appearance")}
        >
          <Icon size={18} />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="row-menu theme-menu"
          align="end"
          sideOffset={8}
        >
          <DropdownMenu.Label>{t("Appearance")}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={preference}
            onValueChange={(value) => {
              setPreference(value as ThemePreference);
              setTheme(value as ThemePreference);
            }}
          >
            {(
              [
                ["light", "Light", Sun],
                ["dark", "Dark", Moon],
                ["system", "System", Monitor],
              ] as const
            ).map(([value, label, ItemIcon]) => (
              <DropdownMenu.RadioItem key={value} value={value}>
                <ItemIcon size={16} />
                {t(label)}
                <DropdownMenu.ItemIndicator>
                  <Check size={14} />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
