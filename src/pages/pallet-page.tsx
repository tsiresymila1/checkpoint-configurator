import PalletCalculator from "@/PalletCalculator";
import { useAuth } from "@/features/auth/auth-provider";
export default function PalletPage() {
  const { user } = useAuth();
  return (
    <PalletCalculator
      key={user!.id}
      storageKey={"checkpoint.pallet.v3:" + user!.id}
    />
  );
}
