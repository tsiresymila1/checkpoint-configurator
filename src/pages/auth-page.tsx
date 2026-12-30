import PasswordGenerator from "@/components/password-generator";
import WorkspaceLoader from "@/components/workspace-loader";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import CpgBrand from "@/components/cpg-brand";
import { useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/features/auth/auth-provider";
export default function AuthPage() {
  const auth = useAuth(),
    location = useLocation(),
    [params] = useSearchParams(),
    setup = location.pathname === "/setup";
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [showPassword, setShowPassword] = useState(false);
  const next = params.get("next"),
    destination =
      next?.startsWith("/") && !next.startsWith("//") ? next : "/projects";
  if (auth.loading) return <WorkspaceLoader />;
  if (auth.user) return <Navigate to={destination} replace />;
  if (auth.error)
    return (
      <div className="status-page">
        <h1>Connection unavailable</h1>
        <p>{auth.error}</p>
        <Button onClick={() => void auth.refresh()}>Retry</Button>
      </div>
    );
  if (auth.setupRequired && !auth.setupEnabled)
    return (
      <div className="auth-page">
        <main>
          <CpgBrand />
          <h1>Account setup pending</h1>
          <p>
            Your server administrator needs to create the first account before
            you can sign in.
          </p>
        </main>
      </div>
    );
  if (setup && !auth.setupRequired) return <Navigate to="/studio/login" replace />;
  if (!setup && auth.setupRequired) return <Navigate to="/setup" replace />;
  return (
    <div className="auth-page">
      <main>
        <CpgBrand />
        <h1>{setup ? "Create your account" : "Welcome back"}</h1>
        <p>
          {setup
            ? "Create your administrator account to get started with CPG Studio."
            : "Sign in to your tools, projects and warehouse configurations."}
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              if (setup) await auth.setup(name.trim(), email, password);
              else await auth.signIn(email, password);
            } catch (error) {
              setError((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {setup && (
            <label>
              Full name
              <Input
                required
                maxLength={100}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          <label>
            Email
            <Input
              required
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Password
            <span className="auth-password-field">
              <Input
                required
                type={showPassword ? "text" : "password"}
                minLength={setup ? 12 : 1}
                maxLength={128}
                autoComplete={setup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="password-visibility"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </Button>
            </span>
          </label>
          {setup && (
            <PasswordGenerator
              value={password}
              onGenerate={setPassword}
              disabled={busy}
            />
          )}
          {setup && (
            <p className="auth-hint">
              Use at least 12 characters for your password.
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button className="auth-submit" disabled={busy} type="submit">
            {busy ? "Please wait…" : setup ? "Create account" : "Sign in"}
            {!busy && <ArrowRight size={17} />}
          </Button>
        </form>
        {!setup && auth.mailEnabled && (
          <p className="auth-hint mt-4!">
            <Link to="/forgotten">Forgotten password?</Link>
          </p>
        )}
        <p className="auth-footnote">
          {setup
            ? "Existing local projects will be linked to this account."
            : "Your projects. Your tools."}
        </p>
      </main>
    </div>
  );
}
