import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api/axios";

function ForgotPassword() {
  const navigate = useNavigate();

  const [method, setMethod] = useState("email"); // "email" | "phone"
  const [step, setStep] = useState(1); // 1 = request OTP, 2 = verify OTP, 3 = new password

  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [verifiedUsername, setVerifiedUsername] = useState("");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [devOtpHint, setDevOtpHint] = useState("");
  const [deliveryMode, setDeliveryMode] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleMethodSwitch = (nextMethod) => {
    setMethod(nextMethod);
    setIdentifier("");
    setOtp("");
    setError("");
    setMessage("");
    setDevOtpHint("");
    setStep(1);
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    setError("");
    setMessage("");
    setDevOtpHint("");
    setDeliveryMode("");

    if (!identifier.trim()) {
      setError(
        method === "email"
          ? "Please enter your registered email address."
          : "Please enter your registered phone number."
      );
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/users/forgot-password/request/", {
        method,
        identifier: identifier.trim(),
      });
      setMessage(res.data?.message || "Verification code sent.");
      setDeliveryMode(res.data?.delivery_mode || "");
      if (res.data?.dev_otp) {
        setDevOtpHint(res.data.dev_otp);
      }
      setResendCooldown(30);
      setStep(2);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (err.request && !err.response
            ? "Cannot reach backend server. Ensure Django is running on port 8000."
            : "Failed to send verification code.")
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    if (!otp.trim() || otp.trim().length < 6) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/users/forgot-password/verify-otp/", {
        method,
        identifier: identifier.trim(),
        otp: otp.trim(),
      });
      setResetToken(res.data?.data?.reset_token || "");
      setVerifiedUsername(res.data?.data?.username || "");
      setMessage("Code verified! Please set your new password.");
      setDevOtpHint("");
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.message || "Invalid or expired verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    if (!newPassword || !confirmPassword) {
      setError("Please enter and confirm your new password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/users/forgot-password/reset/", {
        reset_token: resetToken,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setMessage(res.data?.message || "Password reset successfully!");
      setTimeout(() => {
        navigate("/login");
      }, 1600);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to reset password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center overflow-hidden bg-gradient-to-br from-[#1a0c1e] via-[#091017] to-[#0c1a17] relative p-4">
      <div className="absolute -left-24 bottom-0 w-96 h-96 rounded-full bg-teal-400/10 blur-3xl pointer-events-none" />
      <div className="absolute -right-24 top-0 w-96 h-96 rounded-full bg-emerald-400/10 blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-[420px] px-8 py-8 rounded-2xl bg-slate-900/85 backdrop-blur-xl border border-slate-800 shadow-[0_20px_50px_rgba(0,0,0,0.6)]">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-gradient-to-tr from-teal-400 to-emerald-500 flex items-center justify-center shadow-lg shadow-teal-500/20">
            <svg className="w-6 h-6 text-slate-950" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
            </svg>
          </div>
          <h2 className="text-2xl font-extrabold text-white tracking-wide">
            Recover Password
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            Verify via your registered email or phone number
          </p>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center justify-center space-x-2 mb-5">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-all ${
                s <= step ? "w-10 bg-teal-400" : "w-6 bg-slate-800"
              }`}
            />
          ))}
        </div>

        {/* Channel Switcher (Step 1) */}
        {step === 1 && (
          <div className="flex space-x-2 mb-5 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => handleMethodSwitch("email")}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition ${
                method === "email"
                  ? "bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              Email Address
            </button>
            <button
              type="button"
              onClick={() => handleMethodSwitch("phone")}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold transition ${
                method === "phone"
                  ? "bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow"
                  : "text-gray-400 hover:text-white"
              }`}
            >
              Phone Number
            </button>
          </div>
        )}

        {/* Banners */}
        {error && (
          <div className="mb-4 text-xs p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-center">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-4 text-xs p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-center">
            {message}
          </div>
        )}
        {devOtpHint && (
          <div className="mb-4 text-xs p-2.5 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-300 text-center space-y-1">
            <div>
              Dev Verification Code: <strong className="tracking-widest font-bold">{devOtpHint}</strong>
            </div>
            {deliveryMode === "console" && (
              <p className="text-[11px] text-teal-200/80">
                SMTP/SMS gateway is not configured in backend <code>.env</code> yet, so real email/SMS delivery is in local dev mode.
              </p>
            )}
          </div>
        )}

        {/* Step 1: Enter Email or Phone */}
        {step === 1 && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wider">
                {method === "email" ? "Registered Email" : "Registered Phone Number"}
              </label>
              <input
                type={method === "email" ? "email" : "tel"}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={method === "email" ? "you@example.com" : "+91 9876543210"}
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm placeholder-gray-500 focus:outline-none focus:border-teal-500 transition"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-bold py-3 rounded-xl transition disabled:opacity-50 shadow-lg shadow-teal-500/20 text-sm"
            >
              {loading ? "SENDING CODE..." : "SEND VERIFICATION CODE"}
            </button>
          </form>
        )}

        {/* Step 2: Enter 6-digit OTP */}
        {step === 2 && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <p className="text-xs text-gray-400 text-center">
              Enter the 6-digit code sent to <strong className="text-white">{identifier}</strong>
            </p>
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wider">
                Verification Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="w-full px-4 py-3 bg-slate-950 border border-slate-800 rounded-xl text-white text-center text-lg font-bold tracking-[0.4em] placeholder-gray-600 focus:outline-none focus:border-teal-500 transition"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-bold py-3 rounded-xl transition disabled:opacity-50 shadow-lg shadow-teal-500/20 text-sm"
            >
              {loading ? "VERIFYING..." : "VERIFY CODE"}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setOtp("");
                  setError("");
                  setMessage("");
                }}
                className="text-gray-400 hover:text-white transition"
              >
                ← Change {method === "email" ? "email" : "phone"}
              </button>
              <button
                type="button"
                disabled={resendCooldown > 0 || loading}
                onClick={() => handleRequestOtp()}
                className="text-teal-400 hover:text-teal-300 disabled:text-gray-500 transition"
              >
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend code"}
              </button>
            </div>
          </form>
        )}

        {/* Step 3: Set New Password */}
        {step === 3 && (
          <form onSubmit={handleResetPassword} className="space-y-4">
            {verifiedUsername && (
              <p className="text-xs text-center text-gray-400">
                Setting new password for <strong className="text-teal-400">@{verifiedUsername}</strong>
              </p>
            )}
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wider">
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm placeholder-gray-500 focus:outline-none focus:border-teal-500 transition"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5 uppercase tracking-wider">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="w-full px-4 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-sm placeholder-gray-500 focus:outline-none focus:border-teal-500 transition"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-bold py-3 rounded-xl transition disabled:opacity-50 shadow-lg shadow-teal-500/20 text-sm"
            >
              {loading ? "UPDATING PASSWORD..." : "RESET PASSWORD"}
            </button>
          </form>
        )}

        {/* Back to Login */}
        <div className="mt-6 pt-4 border-t border-slate-800 text-center">
          <Link
            to="/login"
            className="text-xs text-teal-400 hover:text-teal-300 font-semibold transition"
          >
            ← Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ForgotPassword;
