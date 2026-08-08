import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { checkCustomerAuthRateLimit } from "../lib/auth-rate-limit.server";
import { useAuth } from "../lib/auth";
import { getAuthInsforge, getSessionInsforge } from "../lib/insforge";
import { signInCustomer, signUpCustomer, verifyCustomerEmail } from "../lib/customer-auth.server";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Account | Online Store" },
      { name: "robots", content: "noindex, nofollow, noarchive" },
    ],
  }),
  component: AuthPage,
});

type AuthMode = "signin" | "signup" | "verify" | "forgot" | "reset";

type AuthFormValues = {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  otp: string;
};

type PublicAuthConfig = {
  passwordMinLength: number;
  requireNumber: boolean;
  requireLowercase: boolean;
  requireUppercase: boolean;
  requireSpecialChar: boolean;
  verifyEmailMethod: "code" | "link";
  resetPasswordMethod: "code" | "link";
  oAuthProviders: string[];
};

const DEFAULT_AUTH_CONFIG: PublicAuthConfig = {
  passwordMinLength: 6,
  requireNumber: false,
  requireLowercase: false,
  requireUppercase: false,
  requireSpecialChar: false,
  verifyEmailMethod: "code",
  resetPasswordMethod: "code",
  oAuthProviders: ["google"],
};

function getPasswordError(password: string, config: PublicAuthConfig) {
  if (password.length < config.passwordMinLength) {
    return `Password must be at least ${config.passwordMinLength} characters.`;
  }
  if (password.length > 128) return "Password must be 128 characters or fewer.";
  if (config.requireLowercase && !/[a-z]/.test(password)) {
    return "Password must contain a lowercase letter.";
  }
  if (config.requireUppercase && !/[A-Z]/.test(password)) {
    return "Password must contain an uppercase letter.";
  }
  if (config.requireNumber && !/\d/.test(password)) {
    return "Password must contain a number.";
  }
  if (config.requireSpecialChar && !/[^A-Za-z0-9]/.test(password)) {
    return "Password must contain a special character.";
  }
  return "";
}

function getSafeRedirect() {
  const redirectTo = new URLSearchParams(window.location.search).get("redirectTo");
  return redirectTo &&
    redirectTo.startsWith("/") &&
    !redirectTo.startsWith("//") &&
    !redirectTo.startsWith("/admin")
    ? redirectTo
    : null;
}

function AuthPage() {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [resetToken, setResetToken] = useState("");
  const [authConfig, setAuthConfig] = useState(DEFAULT_AUTH_CONFIG);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const redirectingRef = useRef(false);
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const authFormSchema = useMemo(
    () =>
      z
        .object({
          name: z.string().trim().max(100, "Name is too long."),
          email: z.string().trim().email("Enter a valid email address.").max(254),
          password: z.string().max(128, "Password is too long."),
          confirmPassword: z.string().max(128, "Password is too long."),
          otp: z
            .string()
            .regex(/^\d{0,6}$/, "Enter only digits.")
            .max(6),
        })
        .strict()
        .superRefine((values, context) => {
          if (mode === "signup" && values.name.length < 2) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["name"],
              message: "Enter your full name.",
            });
          }
          if (mode === "signup" || mode === "reset") {
            const passwordError = getPasswordError(values.password, authConfig);
            if (passwordError) {
              context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["password"],
                message: passwordError,
              });
            }
          } else if (mode === "signin" && !values.password) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["password"],
              message: "Enter your password.",
            });
          }
          if (
            (mode === "signup" || mode === "reset") &&
            values.password !== values.confirmPassword
          ) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["confirmPassword"],
              message: "Passwords do not match.",
            });
          }
          const requiresOtp =
            mode === "verify" ||
            (mode === "reset" && authConfig.resetPasswordMethod === "code" && !resetToken);
          if (requiresOtp && !/^\d{6}$/.test(values.otp)) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["otp"],
              message: "Enter the six-digit code.",
            });
          }
        }),
    [authConfig, mode, resetToken],
  );
  const {
    register,
    handleSubmit: handleValidatedSubmit,
    getValues,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<AuthFormValues>({
    resolver: zodResolver(authFormSchema),
    defaultValues: { name: "", email: "", password: "", confirmPassword: "", otp: "" },
  });

  useEffect(() => {
    let cancelled = false;
    void getSessionInsforge().then((client) => {
      void client.auth.getPublicAuthConfig().then(({ data }) => {
        if (cancelled || !data) return;
        setAuthConfig({
          passwordMinLength: data.passwordMinLength,
          requireNumber: data.requireNumber,
          requireLowercase: data.requireLowercase,
          requireUppercase: data.requireUppercase,
          requireSpecialChar: data.requireSpecialChar,
          verifyEmailMethod: data.verifyEmailMethod,
          resetPasswordMethod: data.resetPasswordMethod,
          oAuthProviders: data.oAuthProviders,
        });
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callbackType = params.get("insforge_type");
    const callbackStatus = params.get("insforge_status");
    const token = params.get("token");

    const frame = window.requestAnimationFrame(() => {
      if (callbackType === "verify_email" && callbackStatus === "success") {
        setNotice("Email verified. You can now sign in.");
        setMode("signin");
      } else if (callbackType === "reset_password" && callbackStatus === "ready" && token) {
        setResetToken(token);
        setMode("reset");
        setNotice("Choose a new password for your account.");
      } else if (callbackStatus === "error") {
        setError("The authentication link is invalid or expired. Please request a new one.");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!user || redirectingRef.current) return;
    redirectingRef.current = true;

    if (user.role === "admin") {
      void navigate({ to: "/admin" });
      return;
    }

    const redirectTo = getSafeRedirect();
    if (redirectTo) {
      void navigate({ to: redirectTo as never, search: {} as never });
    } else {
      void navigate({ to: "/shop", search: { category: "All", q: "" } });
    }
  }, [navigate, user]);

  const resetFeedback = () => {
    setError("");
    setNotice("");
    clearErrors();
  };

  const switchMode = (nextMode: AuthMode) => {
    resetFeedback();
    setMode(nextMode);
    setValue("password", "");
    setValue("confirmPassword", "");
    setValue("otp", "");
    if (nextMode !== "reset") setResetToken("");
  };

  const checkAuthRateLimit = async (
    action:
      "signin" | "signup" | "verify" | "resend-verification" | "request-reset" | "reset-password",
    submittedEmail = getValues("email"),
  ) => {
    const result = await checkCustomerAuthRateLimit({ data: { email: submittedEmail, action } });
    if (!result.success) throw new Error(result.error);
  };

  const submitAuth = async (values: AuthFormValues) => {
    resetFeedback();
    setLoading(true);

    try {
      const normalizedEmail = values.email.trim().toLowerCase();

      if (mode === "signup") {
        await checkAuthRateLimit("signup", normalizedEmail);

        const result = await signUpCustomer({
          data: {
            email: normalizedEmail,
            password: values.password,
            name: values.name.trim(),
          },
        });
        if (!result.success) throw new Error(result.error);

        if (result.requireEmailVerification) {
          setValue("password", "");
          setValue("confirmPassword", "");
          if (authConfig.verifyEmailMethod === "code") {
            setMode("verify");
            setNotice("Enter the six-digit verification code sent to your email.");
          } else {
            setMode("signin");
            setNotice("Check your email and open the verification link before signing in.");
          }
          return;
        }

        toast.success("Account created successfully.");
        await refreshUser();
        return;
      }

      if (mode === "signin") {
        await checkAuthRateLimit("signin", normalizedEmail);
        const result = await signInCustomer({
          data: { email: normalizedEmail, password: values.password },
        });
        if (!result.success) {
          if (result.requiresVerification) {
            setMode("verify");
            setValue("password", "");
            setNotice("Verify your email to finish signing in.");
            return;
          }
          throw new Error(result.error);
        }

        toast.success("Welcome back.");
        await refreshUser();
        return;
      }

      if (mode === "verify") {
        await checkAuthRateLimit("verify", normalizedEmail);
        const result = await verifyCustomerEmail({
          data: { email: normalizedEmail, otp: values.otp },
        });
        if (!result.success) throw new Error(result.error);

        toast.success("Email verified.");
        await refreshUser();
        return;
      }

      if (mode === "forgot") {
        await checkAuthRateLimit("request-reset", normalizedEmail);
        const authClient = await getAuthInsforge();
        const { error: resetEmailError } = await authClient.auth.sendResetPasswordEmail({
          email: normalizedEmail,
          redirectTo: `${window.location.origin}/auth`,
        });
        if (resetEmailError) throw resetEmailError;

        if (authConfig.resetPasswordMethod === "code") {
          setMode("reset");
          setNotice("Enter the six-digit reset code sent to your email.");
        } else {
          setNotice("Check your email for a password reset link.");
        }
        return;
      }

      await checkAuthRateLimit("reset-password", normalizedEmail);
      const authClient = await getAuthInsforge();

      let token = resetToken;
      if (!token) {
        const { data, error: exchangeError } = await authClient.auth.exchangeResetPasswordToken({
          email: normalizedEmail,
          code: values.otp,
        });
        if (exchangeError || !data?.token) {
          throw exchangeError || new Error("Reset code could not be verified.");
        }
        token = data.token;
      }

      const { error: resetError } = await authClient.auth.resetPassword({
        newPassword: values.password,
        otp: token,
      });
      if (resetError) throw resetError;

      setValue("password", "");
      setValue("confirmPassword", "");
      setValue("otp", "");
      setResetToken("");
      setMode("signin");
      setNotice("Password updated. You can now sign in.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "";
      if (/too many|rate limit|try again/i.test(message)) {
        setError("Too many attempts. Please wait and try again.");
      } else if (
        message.startsWith("Password") ||
        message === "Passwords do not match." ||
        message.startsWith("Please enter") ||
        message.startsWith("Enter the six-digit")
      ) {
        setError(message);
      } else if (mode === "verify") {
        setError("The verification code is invalid or expired.");
      } else if (mode === "forgot") {
        setError("A reset email could not be sent. Please wait and try again.");
      } else if (mode === "reset") {
        setError("The password reset could not be completed. Request a new code and try again.");
      } else if (mode === "signup") {
        setError("Account creation could not be completed.");
      } else {
        setError("Unable to sign in with those credentials.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    resetFeedback();
    setLoading(true);
    try {
      const currentEmail = getValues("email").trim().toLowerCase();
      await checkAuthRateLimit("resend-verification", currentEmail);
      const authClient = await getAuthInsforge();
      const { error: resendError } = await authClient.auth.resendVerificationEmail({
        email: currentEmail,
        redirectTo: `${window.location.origin}/auth`,
      });
      if (resendError) throw resendError;
      setNotice("A new verification message has been sent.");
    } catch (caughtError) {
      const message = caughtError instanceof Error ? caughtError.message : "";
      setError(
        /too many|rate limit|try again/i.test(message)
          ? "Too many attempts. Please wait and try again."
          : "A new verification message could not be sent yet.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    resetFeedback();
    setLoading(true);
    try {
      const authClient = await getAuthInsforge();
      const { error: googleError } = await authClient.auth.signInWithOAuth("google", {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (googleError) throw googleError;
    } catch {
      setError("Google sign-in could not be started. Please try again.");
      setLoading(false);
    }
  };

  const titles: Record<AuthMode, { heading: string; description: string; submit: string }> = {
    signin: {
      heading: "Welcome Back",
      description: "Sign in to access your orders, wishlist, and account.",
      submit: "Sign In",
    },
    signup: {
      heading: "Create an Account",
      description: "Create an account to manage your orders and wishlist.",
      submit: "Sign Up",
    },
    verify: {
      heading: "Verify Your Email",
      description: "Enter the code sent to your email address.",
      submit: "Verify Email",
    },
    forgot: {
      heading: "Reset Your Password",
      description: "We will send a secure reset code to your email.",
      submit: "Send Reset Code",
    },
    reset: {
      heading: "Choose a New Password",
      description: "Enter your reset code and choose a new password.",
      submit: "Update Password",
    },
  };
  const copy = titles[mode];
  const showPassword = mode === "signin" || mode === "signup" || mode === "reset";
  const showConfirmPassword = mode === "signup" || mode === "reset";
  const showOtp =
    mode === "verify" ||
    (mode === "reset" && authConfig.resetPasswordMethod === "code" && !resetToken);
  const showGoogle =
    (mode === "signin" || mode === "signup") && authConfig.oAuthProviders.includes("google");

  return (
    <div className="flex min-h-screen bg-cream">
      <div className="relative hidden bg-cocoa-deep lg:block lg:w-1/2">
        <div className="absolute inset-0 z-10 bg-black/20" />
        <img
          src="/assets/hero-products.webp"
          alt=""
          loading="eager"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 z-20 flex flex-col justify-end p-12 text-cream">
          <p className="mb-4 font-display text-5xl">Manage your store account.</p>
          <p className="max-w-md text-lg text-cream/80">
            Sign in to manage your orders and wishlist, or create an account to get started.
          </p>
        </div>
      </div>

      <div className="flex w-full items-center justify-center px-4 py-10 sm:px-8 lg:w-1/2 lg:p-16">
        <div className="w-full max-w-md">
          <h1 className="mb-2 font-display text-3xl font-semibold text-ink">{copy.heading}</h1>
          <p className="mb-7 text-sm text-mute">{copy.description}</p>

          {error && (
            <div
              id="customer-auth-error"
              role="alert"
              aria-live="polite"
              className="mb-5 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              id="customer-auth-notice"
              role="status"
              aria-live="polite"
              className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
            >
              {notice}
            </div>
          )}

          <form
            onSubmit={handleValidatedSubmit(submitAuth)}
            className="flex flex-col gap-4"
            aria-busy={loading}
            noValidate
          >
            {mode === "signup" && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-sm font-medium text-ink">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  {...register("name")}
                  disabled={loading}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={errors.name ? "auth-name-error" : undefined}
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="Your full name"
                />
                {errors.name?.message && (
                  <p id="auth-name-error" role="alert" className="mt-1.5 text-sm text-red-700">
                    {errors.name.message}
                  </p>
                )}
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-ink">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                {...register("email")}
                disabled={loading}
                aria-invalid={Boolean(errors.email)}
                aria-describedby={
                  errors.email ? "auth-email-error" : error ? "customer-auth-error" : undefined
                }
                className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                placeholder="you@example.com"
              />
              {errors.email?.message && (
                <p id="auth-email-error" role="alert" className="mt-1.5 text-sm text-red-700">
                  {errors.email.message}
                </p>
              )}
            </div>

            {showOtp && (
              <div>
                <label htmlFor="auth-code" className="mb-1.5 block text-sm font-medium text-ink">
                  Six-Digit Code
                </label>
                <input
                  id="auth-code"
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  {...register("otp")}
                  disabled={loading}
                  aria-invalid={Boolean(errors.otp)}
                  aria-describedby={errors.otp ? "auth-code-error" : undefined}
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-center text-lg text-ink focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="000000"
                />
                {errors.otp?.message && (
                  <p id="auth-code-error" role="alert" className="mt-1.5 text-sm text-red-700">
                    {errors.otp.message}
                  </p>
                )}
              </div>
            )}

            {showPassword && (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-4">
                  <label htmlFor="auth-password" className="text-sm font-medium text-ink">
                    {mode === "reset" ? "New Password" : "Password"}
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="min-h-11 text-sm font-medium text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === "signin" ? undefined : authConfig.passwordMinLength}
                  maxLength={128}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  {...register("password")}
                  disabled={loading}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password
                      ? "auth-password-error"
                      : error
                        ? "customer-auth-error"
                        : undefined
                  }
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder={mode === "reset" ? "Enter a new password" : "Enter your password"}
                />
                {errors.password?.message && (
                  <p id="auth-password-error" role="alert" className="mt-1.5 text-sm text-red-700">
                    {errors.password.message}
                  </p>
                )}
                {(mode === "signup" || mode === "reset") && (
                  <p className="mt-1.5 text-xs text-mute">
                    Use at least {authConfig.passwordMinLength} characters.
                  </p>
                )}
              </div>
            )}

            {showConfirmPassword && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={authConfig.passwordMinLength}
                  maxLength={128}
                  autoComplete="new-password"
                  {...register("confirmPassword")}
                  disabled={loading}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  aria-describedby={
                    errors.confirmPassword ? "auth-confirm-password-error" : undefined
                  }
                  className="min-h-12 w-full rounded-xl border border-border bg-white px-4 py-3 text-base text-ink transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-60"
                  placeholder="Confirm your password"
                />
                {errors.confirmPassword?.message && (
                  <p
                    id="auth-confirm-password-error"
                    role="alert"
                    className="mt-1.5 text-sm text-red-700"
                  >
                    {errors.confirmPassword.message}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-cocoa-deep px-6 py-3.5 text-sm font-semibold text-cream shadow-md transition hover:bg-cocoa focus:outline-none focus:ring-2 focus:ring-gold focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {loading ? "Please wait..." : copy.submit}
            </button>
          </form>

          {mode === "verify" && (
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={loading}
              className="mt-3 min-h-11 w-full text-sm font-semibold text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-50"
            >
              Send a new code
            </button>
          )}

          {showGoogle && (
            <>
              <div className="my-7 flex items-center gap-4">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs font-medium text-mute">OR</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full border border-border bg-white px-6 py-3.5 text-sm font-medium text-ink shadow-sm transition hover:border-gold hover:text-gold focus:outline-none focus:ring-2 focus:ring-gold/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
                Continue with Google
              </button>
            </>
          )}

          {(mode === "signin" || mode === "signup") && (
            <p className="mt-7 text-center text-sm text-mute">
              {mode === "signin" ? "Don't have an account?" : "Already have an account?"}{" "}
              <button
                type="button"
                onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}
                className="min-h-11 font-semibold text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                {mode === "signin" ? "Sign up" : "Sign in"}
              </button>
            </p>
          )}

          {(mode === "verify" || mode === "forgot" || mode === "reset") && (
            <button
              type="button"
              onClick={() => switchMode("signin")}
              className="mt-5 min-h-11 w-full text-sm font-semibold text-cocoa-deep transition hover:text-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
