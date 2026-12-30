import { Color, Icon, MenuBarExtra, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { menuBarDot, toDataUri } from "./lib/svg";
import { RunnerChoice, runnerMenu } from "./runner/menu";
import { RunnerState } from "./runner/parse";
import { applyRunner, readLastRunner, refreshRunner } from "./runner/run";

const ICONS: Record<RunnerState, string> = {
  serving: toDataUri(menuBarDot({ filled: true })),
  blocked: toDataUri(menuBarDot({ filled: true, color: "raycast-orange" })),
  off: toDataUri(menuBarDot({ filled: false })),
};

export default function RunnerMenuBar() {
  // No useCachedPromise: its cache would rewrite Tinycast's store on every run.
  const last = usePromise(readLastRunner);
  const {
    data: fresh,
    isLoading,
    revalidate,
  } = usePromise(() => refreshRunner());
  const data = fresh ?? last.data;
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
