import { ScreenBar } from "../components/ScreenBar";
import { BugWindowFields } from "./BugWindowFields";
import { BuildRules } from "./BuildRules";
import { PromptInstructions } from "./PromptInstructions";
import { RedactionKeys } from "./RedactionKeys";
import { TemplateEditor } from "./TemplateEditor";
import type { EditableSettings } from "./use-settings";

interface SettingsPanelProps {
  editable: EditableSettings;
  currentSite: string | undefined;
  onBack: () => void;
}

export function SettingsPanel({ editable, currentSite, onBack }: SettingsPanelProps) {
  const { settings, problem, save } = editable;
  return (
    <>
      <ScreenBar title="Settings" onBack={onBack} />
      <div className="content settings">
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
            <TemplateEditor
              templates={settings.ticketTemplates}
              onChange={(ticketTemplates) => {
                void save({ ticketTemplates });
              }}
            />
            <PromptInstructions
              saved={settings.extraInstructions}
              onChange={(extraInstructions) => {
                void save({ extraInstructions });
              }}
            />
            <BugWindowFields
              saved={settings.bugWindow}
              onChange={(bugWindow) => {
                void save({ bugWindow });
              }}
            />
          </>
        )}
      </div>
    </>
  );
}
