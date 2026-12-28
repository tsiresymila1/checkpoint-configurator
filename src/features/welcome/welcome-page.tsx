import { LanguageProvider } from "@/features/client-area/language";
import Invitation from "@/features/welcome/invitation";
import WelcomeFrame from "@/features/welcome/welcome-frame";

/** Where the private link of an invitation arrives. The token is after the #. */
export default function WelcomePage() {
  return (
    <LanguageProvider>
      <WelcomeFrame>
        <Invitation token={window.location.hash.slice(1)} />
      </WelcomeFrame>
    </LanguageProvider>
  );
}
