import { Color, Icon, MenuBarExtra, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { menuBarDot, toDataUri } from "./lib/svg";
import { RunnerChoice, runnerMenu } from "./runner/menu";
import { RunnerState } from "./runner/parse";
import { applyRunner, loadRunner } from "./runner/run";

const ICONS: Record<RunnerState, string> = {
  serving: toDataUri(menuBarDot({ filled: true })),
  blocked: toDataUri(menuBarDot({ filled: true, color: "raycast-orange" })),
  off: toDataUri(menuBarDot({ filled: false })),
};

export default function RunnerMenuBar() {
  const { data, isLoading, revalidate } = useCachedPromise(
    () => loadRunner(),
    [],
    { keepPreviousData: true },
  );
  const menu = data ? runnerMenu(data) : null;

  const choice = ({ title, args, checked }: RunnerChoice) => (
    <MenuBarExtra.Item
      key={title}
      icon={checked ? Icon.Checkmark : undefined}
      title={title}
      onAction={async () => {
        await applyRunner(args, showHUD);
        await revalidate();
      }}
    />
  );

  return (
    <MenuBarExtra
      icon={ICONS[menu?.icon ?? "off"]}
      isLoading={isLoading}
      tooltip={menu ? `Runner — ${menu.headline}` : "Runner"}
    >
      {menu && (
        <>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              icon={
                menu.icon === "blocked"
                  ? { source: Icon.Warning, tintColor: Color.Orange }
                  : undefined
              }
              title={menu.headline}
            />
            {menu.details.map((line) => (
              <MenuBarExtra.Item key={line} title={line} />
            ))}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section title="Mode">
            {menu.modes.map(choice)}
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>{choice(menu.home)}</MenuBarExtra.Section>
        </>
      )}
    </MenuBarExtra>
  );
}
