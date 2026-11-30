import { PanelSection, PanelSectionRow, ToggleField, staticClasses } from "@decky/ui";
import { definePlugin } from "@decky/api";
import { useState } from "react";
import { FaThLarge } from "react-icons/fa";

// Steam's library sort ids; the sorts not listed here never group
const SORTS: [number, string][] = [
  [5, "Last Played"],
  [4, "Hours Played"],
  [6, "Release Date"],
  [8, "Size on Disk"],
  [9, "Metacritic Score"],
  [11, "Steam Review"],
];
const STORAGE_KEY = "no-library-groups";

type Settings = Record<number, boolean>;
type Section = { subSectionName: string; children: unknown[] };

const loadSettings = (): Settings => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return {};
  }
};

// One state object shared across plugin reloads. A wrapper left installed by an earlier load keeps
// reading the live flag and settings through this, so it never goes stale.
type State = { active: boolean; settings: Settings };
const state: State = ((window as any).__noLibraryGroups ??= { active: false, settings: loadSettings() });

const isEnabled = (sort: number) => state.settings[sort] ?? true;

// Collapse the library grid's sort sections into one continuous section
const merge = (props: any) => {
  const sections: Section[] | undefined = props?.childSections;
  if (!state.active || !Array.isArray(sections) || sections.length < 2 || !isEnabled(props.eSortBy)) return props;
  return {
    ...props,
    childSections: [{ ...sections[0], subSectionName: "", children: sections.flatMap((s) => s.children) }],
  };
};

const NAMES = ["jsx", "jsxs"] as const;

// Wrap whatever SP_JSX currently is. Wrappers carry __nlgOrig so we never double-wrap and can tell
// our own hook from the original. Returns true once both runtime fns are ours.
const install = (): boolean => {
  const sp = (window as any).SP_JSX;
  if (!sp) return false;
  for (const name of NAMES) {
    const cur = sp[name];
    if (typeof cur === "function" && !cur.__nlgOrig) {
      const orig = cur;
      const wrapped = (type: unknown, props: any, key?: unknown) => orig(type, merge(props), key);
      (wrapped as any).__nlgOrig = orig;
      sp[name] = wrapped;
    }
  }
  return NAMES.every((name) => typeof sp[name] === "function" && !!sp[name].__nlgOrig);
};

// Steam creates window.SP_JSX after the plugin loads AND swaps it again during the session (when
// another library plugin re-renders), so a one-time wrap falls off. Re-assert on a light loop that
// never stops; install() is a cheap no-op once we are already wrapped.
// ponytail: permanent 1.5s self-heal, the only thing that survives SP_JSX being swapped mid-session.
const startKeepalive = () => {
  install();
  setTimeout(startKeepalive, 1500);
};

const Content = () => {
  const [current, setCurrent] = useState(state.settings);
  const toggle = (sort: number, enabled: boolean) => {
    state.settings = { ...state.settings, [sort]: enabled };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings));
    setCurrent(state.settings);
  };
  return (
    <PanelSection title="Remove groups when sorting by">
      {SORTS.map(([sort, label]) => (
        <PanelSectionRow key={sort}>
          <ToggleField label={label} checked={current[sort] ?? true} onChange={(enabled) => toggle(sort, enabled)} />
        </PanelSectionRow>
      ))}
    </PanelSection>
  );
};

export default definePlugin(() => {
  state.settings = loadSettings();
  state.active = true;
  startKeepalive();
  return {
    name: "No Library Groups",
    titleView: <div className={staticClasses.Title}>No Library Groups</div>,
    content: <Content />,
    icon: <FaThLarge />,
    onDismount() {
      // Go inert instead of unhooking: another plugin (or a newer copy of us) may have wrapped on top
      // and still calls through, so flipping the flag is safer than restoring the original.
      state.active = false;
    },
  };
});
