import { AccountPage } from "../account-page"
import { AiSettings } from "./ai-settings"
import { ThemeSettings } from "./theme-settings"

export default function SettingsPage() {
  return (
    <AccountPage
      title="Настройки"
      render={(sessionView) => (
        <div className="grid gap-6">
          <ThemeSettings />
          <AiSettings key={sessionView} sessionView={sessionView} />
        </div>
      )}
    />
  )
}
