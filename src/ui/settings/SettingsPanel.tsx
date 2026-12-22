import { BuildRules } from "./BuildRules";
import { RedactionKeys } from "./RedactionKeys";
import type { EditableSettings } from "./use-settings";

interface SettingsPanelProps {
  editable: EditableSettings;
  currentSite: string | undefined;
}

export function SettingsPanel({ editable, currentSite }: SettingsPanelProps) {
  const { settings, problem, save } = editable;
  return (
    <details className="settings">
      <summary>Settings</summary>
      {problem !== null && (
        <p role="alert" className="error">
          {problem}
        </p>
      )}
      {settings && (
        <>
          <BuildRules
            key={currentSite}
            rules={settings.buildRules}
            currentSite={currentSite}
            onChange={(buildRules) => {
              void save({ buildRules });
            }}
          />
          <RedactionKeys
            keys={settings.redactionKeys}
            onChange={(redactionKeys) => {
              void save({ redactionKeys });
            }}
          />
        </>
      )}
    </details>
  );
}
