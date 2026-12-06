import { AccountPage } from "../account-page"
import { ThemeSettings } from "./theme-settings"

export default function SettingsPage() {
  return <AccountPage title="Настройки" render={() => <ThemeSettings />} />
}
