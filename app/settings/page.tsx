import { AccountPage } from "../account-page"
import { AiSettings } from "./ai-settings"
import { LeavePair } from "./leave-pair"
import { ThemeSettings } from "./theme-settings"

export default function SettingsPage() {
  return (
    <AccountPage
      title="Настройки"
      render={(sessionView) => (
        <div className="grid gap-6">
          <ThemeSettings />
          <AiSettings key={sessionView} sessionView={sessionView} />
          <LeavePair key={"pair-" + sessionView} sessionView={sessionView} />
        </div>
      )}
    />
  )
}
