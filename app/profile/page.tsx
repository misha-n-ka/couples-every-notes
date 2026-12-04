import { AccountPage } from "../account-page"
import { ProfileForm } from "./profile-form"
import { ProfileSignOut } from "./sign-out"

export default function ProfilePage() {
  return (
    <AccountPage
      title="Профиль"
      render={(sessionView) => (
        <div className="grid gap-6">
          <ProfileForm sessionView={sessionView} />
          <ProfileSignOut sessionView={sessionView} />
        </div>
      )}
    />
  )
}
