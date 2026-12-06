import { AccountPage } from "../account-page"
import { ProfileForm } from "./profile-form"

export default function ProfilePage() {
  return (
    <AccountPage
      title="Профиль"
      render={(sessionView) => <ProfileForm sessionView={sessionView} />}
    />
  )
}
