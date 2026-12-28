import { api, json } from "@/api";
import { useAuth } from "@/features/auth/auth-provider";
import { useLanguage } from "@/features/client-area/language";
import { ROLE_NAMES, ROLE_RIGHTS } from "@/features/client-area/roles";
import Card from "@/features/client-area/ui/card";
import PageForm from "@/features/client-area/ui/page-form";
import PageHead from "@/features/client-area/ui/page-head";

export default function AccountPage() {
  const { user, updateProfile } = useAuth();
  const { t } = useLanguage();
  const { name, email, role } = user!;
  return (
    <>
      <PageHead title="My account" text={`${t(ROLE_NAMES[role])}. ${t(ROLE_RIGHTS[role])}.`} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Profile">
          <p className="mb-4 text-sm text-muted-foreground">{email}</p>
          <PageForm
            submit="Save profile"
            done="Profile saved"
            fields={[{ name: "name", label: "Full name", value: name, required: true }]}
            onSubmit={(values) => updateProfile(values.name)}
          />
        </Card>
        <Card title="Password">
          <PageForm
            submit="Change password"
            done="Password changed. Your other devices are signed out."
            fields={[
              { name: "current_password", label: "Current password", type: "password", required: true },
              { name: "new_password", label: "New password (12 characters at least)", type: "new-password", required: true },
            ]}
            onSubmit={(values) => api("/auth/password", json(values))}
          />
        </Card>
      </div>
    </>
  );
}
