import { AccountPage } from "../account-page"
import { AssistantChat } from "./chat"

export default function AssistantPage() {
  return (
    <AccountPage
      title="Ассистент"
      render={(sessionView) => (
        <AssistantChat key={sessionView} sessionView={sessionView} />
      )}
    />
  )
}
