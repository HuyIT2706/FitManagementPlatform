"use client";

import {
  useState,
  useEffect,
  useCallback,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useGoogleLogin } from "@react-oauth/google";
import { mutate as globalMutate } from "swr";
import apiClient from "../../api/axios";
import type { UserDataHome } from "../../interface";
import { handleRoleRedirect } from "../../utils/authRedirect";
import { toast } from "../../utils/toast";
import { autoSyncPushSubscription } from "../../utils/pushNotification";
import {
  getPendingInvite,
  isInvitePath,
  savePendingInvite,
} from "../../utils/pendingInvite";
import { compressDataUrlImage } from "../../utils/imageCompression";
import { writeSwrCache } from "../../utils/swrCache";

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

export type AuthMode = "LOGIN" | "REGISTER";
export type RegisterRole = "USER" | "PT";

interface AuthResponsePayload {
  access_token?: string;
  refresh_token?: string;
  user: UserDataHome;
  isPendingPtApproval?: boolean;
}

interface GoogleUserInfo {
  email?: string;
  name?: string;
  picture?: string;
}

function isCapacitorNativePlatform(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor?.isNativePlatform?.(),
  );
}

function persistAuthSession(data: AuthResponsePayload): void {
  if (!data.access_token) return;
  localStorage.setItem("jwt_token", data.access_token);
  if (data.refresh_token) {
    localStorage.setItem("refresh_token", data.refresh_token);
  }
  if (data.user) {
    writeSwrCache("me", data.user);
    void globalMutate("/users/me", data.user, false);
  }
  autoSyncPushSubscription();
}

function extractAuthErrorMessage(err: unknown): string {
  if (err && typeof err === "object") {
    const axErr = err as {
      message?: string;
      response?: { data?: { message?: string } };
    };
    if (axErr.response?.data?.message) {
      return axErr.response.data.message;
    }
    if (axErr.message?.includes("Network Error")) {
      return "Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại kết nối mạng hoặc backend!";
    }
    if (axErr.message) {
      return axErr.message;
    }
  }
  return "Đã có lỗi xảy ra";
}

function extractOAuthTokenFromUrl(url: string): string | null {
  let token: string | null = null;
  if (url.includes("#")) {
    const hash = url.split("#")[1];
    token = new URLSearchParams(hash).get("access_token");
  }
  if (!token && url.includes("?")) {
    const query = url.split("?")[1];
    const params = new URLSearchParams(query);
    token = params.get("token") || params.get("access_token");
  }
  return token;
}

/**
 * Manages authentication state, session checks, Google OAuth (web & Capacitor),
 * PT avatar compression, and form submission for the login/register page.
 */
export function useLoginFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = searchParams.get("redirect");
  const initialMode = searchParams.get("mode");

  const [authMode, setAuthMode] = useState<AuthMode>(
    initialMode === "register" ? "REGISTER" : "LOGIN",
  );
  const [role, setRole] = useState<RegisterRole>("USER");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // PT specific fields
  const [avatarUrl, setAvatarUrl] = useState("");
  const [experienceYears, setExperienceYears] = useState<number | "">(2);
  const [specialties, setSpecialties] = useState(
    "Tăng cơ, Giảm mỡ, Calisthenics",
  );
  const [bio, setBio] = useState("");

  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pendingPtNotice, setPendingPtNotice] = useState<string | null>(null);
  const [mobileAuthRedirectUrl, setMobileAuthRedirectUrl] = useState<
    string | null
  >(null);

  useEffect(() => {
    if (isInvitePath(redirectPath)) {
      savePendingInvite(redirectPath);
    }
  }, [redirectPath]);

  useEffect(() => {
    const token = localStorage.getItem("jwt_token");
    if (!token) return;

    apiClient
      .get<UserDataHome>("/users/me")
      .then((res) => {
        if (res.data?.role === "PT" && res.data?.isApprovedPt === false) {
          setPendingPtNotice(
            res.data?.ptApplicationStatus === "REJECTED"
              ? "Hồ sơ Huấn luyện viên của bạn đã bị từ chối. Vui lòng liên hệ ban quản trị."
              : "Tài khoản PT của bạn đã đăng ký thành công và đang chờ Admin kiểm duyệt trước khi truy cập!",
          );
          return;
        }
        if (res.data && res.data.role) {
          void globalMutate("/users/me", res.data, false);
          handleRoleRedirect(res.data, router, redirectPath);
        }
      })
      .catch((err: unknown) => {
        const status = (err as { response?: { status?: number } })?.response
          ?.status;
        if (status === 401 || status === 403) {
          localStorage.removeItem("jwt_token");
          localStorage.removeItem("refresh_token");
        }
      });
  }, [router, redirectPath]);

  const handleGoogleAuthWithToken = useCallback(
    async (accessToken: string) => {
      try {
        setLoading(true);
        localStorage.removeItem("jwt_token");

        let userInfo: GoogleUserInfo | undefined;
        try {
          const res = await fetch(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            {
              headers: {
                Authorization: `Bearer ${accessToken}`,
              },
            },
          );
          if (res.ok) {
            userInfo = await res.json();
          }
        } catch (fetchErr) {
          console.warn(
            "Client-side Google userinfo fetch skipped/failed:",
            fetchErr,
          );
        }

        let data: AuthResponsePayload;
        try {
          const response = await apiClient.post("/auth/google", {
            token: accessToken,
            userInfo,
          });
          data = response.data;
        } catch {
          toast.error("Thiếu mã key Google");
          const API_BASE_URL =
            process.env.NEXT_PUBLIC_API_URL || "http://localhost:3100";
          const nativeRes = await fetch(`${API_BASE_URL}/auth/google`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              token: accessToken,
              userInfo,
            }),
          });
          if (!nativeRes.ok) {
            const errJson = await nativeRes.json().catch(() => null);
            throw new Error(
              errJson?.message ||
                `Xác thực Google thất bại (Mã lỗi ${nativeRes.status})`,
            );
          }
          data = await nativeRes.json();
        }

        if (data.access_token) {
          persistAuthSession(data);
        }

        if (data.isPendingPtApproval) {
          const notice =
            "Tài khoản PT của bạn đã đăng ký thành công và đang chờ Admin kiểm duyệt trước khi truy cập giao diện PT!";
          setPendingPtNotice(notice);
          toast.info(
            "Tài khoản Huấn luyện viên đang chờ Admin phê duyệt!",
            "Thông báo",
          );
          setLoading(false);
          return;
        }

        const displayName =
          data.user?.fullName ||
          (data.user as unknown as { name?: string })?.name ||
          userInfo?.name ||
          "";

        toast.success(
          `Chào mừng ${displayName} quay trở lại!`,
          "Đăng nhập Google thành công",
        );

        const effectiveRedirect = isInvitePath(redirectPath)
          ? redirectPath
          : getPendingInvite();
        handleRoleRedirect(data.user, router, effectiveRedirect);
      } catch (err: unknown) {
        console.error("Google login error:", err);
        const errObj = err as {
          response?: { data?: { message?: string } };
          message?: string;
        };
        const backendMessage = errObj.response?.data?.message;
        const msg =
          backendMessage ||
          (errObj.message && errObj.message.includes("Network Error")
            ? "Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại kết nối mạng hoặc backend!"
            : err instanceof Error
              ? err.message
              : "Đã có lỗi xảy ra khi xác thực Google");
        toast.error(msg, "Đăng nhập Google thất bại");
      } finally {
        setLoading(false);
      }
    },
    [router, redirectPath],
  );

  // Listen for OAuth deep link in Capacitor native app
  useEffect(() => {
    if (typeof window === "undefined") return;

    let cleanup: (() => void) | undefined;

    const registerDeepLinkListener = async () => {
      try {
        if (!isCapacitorNativePlatform()) return;

        const { App } = await import("@capacitor/app");
        const listener = await App.addListener("appUrlOpen", async (data) => {
          try {
            const { Browser } = await import("@capacitor/browser");
            await Browser.close().catch(() => {});
          } catch {
            // ignore
          }

          const token = extractOAuthTokenFromUrl(data.url);
          if (token) {
            void handleGoogleAuthWithToken(token);
          }
        });

        cleanup = () => {
          void listener.remove();
        };
      } catch {
        // Not native or Capacitor App plugin not available
      }
    };

    void registerDeepLinkListener();

    return () => {
      if (cleanup) cleanup();
    };
  }, [handleGoogleAuthWithToken]);

  // Check for Google OAuth redirect callback in URL hash/query
  useEffect(() => {
    if (typeof window === "undefined") return;

    const isNative = Boolean(
      navigator.userAgent.includes("NutriCoreApp") ||
        isCapacitorNativePlatform(),
    );

    const hash = window.location.hash;
    const search = window.location.search;
    const searchParamsObj = new URLSearchParams(search);
    const hashParams = new URLSearchParams(
      hash.startsWith("#") ? hash.substring(1) : hash,
    );

    const isMobileFlow =
      searchParamsObj.get("state") === "mobile_app" ||
      hashParams.get("state") === "mobile_app";

    const token =
      hashParams.get("access_token") ||
      searchParamsObj.get("access_token") ||
      searchParamsObj.get("token");

    // Mobile browser: redirect to app deep link
    if (token && isMobileFlow && !isNative) {
      const appDeepLink = `vn.nutricore.app://login#access_token=${encodeURIComponent(token)}`;
      setMobileAuthRedirectUrl(appDeepLink);
      window.location.href = appDeepLink;
      return;
    }

    // Direct web redirect or native app handling
    if (token && (!isMobileFlow || isNative)) {
      if (hash.includes("access_token=")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
      void handleGoogleAuthWithToken(token);
    }
  }, [searchParams, handleGoogleAuthWithToken]);

  const googleLogin = useGoogleLogin({
    onSuccess: (tokenResponse) => {
      if (tokenResponse.access_token) {
        void handleGoogleAuthWithToken(tokenResponse.access_token);
      } else {
        toast.error("Không nhận được mã xác thực từ Google. Vui lòng thử lại.");
      }
    },
    onError: (errorResponse) => {
      console.warn("Google login error or popup closed:", errorResponse);
      toast.error(
        "Đăng nhập Google không thành công hoặc cửa sổ đăng nhập đã bị đóng.",
        "Đăng nhập thất bại",
      );
    },
  });

  const handleGoogleClick = async () => {
    if (!GOOGLE_CLIENT_ID) {
      toast.warning(
        "Chưa cấu hình Google Client ID trong hệ thống.",
        "Thông báo",
      );
      return;
    }

    const isApp =
      typeof window !== "undefined" &&
      (navigator.userAgent.includes("NutriCoreApp") ||
        isCapacitorNativePlatform());

    const isMobile =
      typeof window !== "undefined" &&
      (isApp || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));

    // Use redirect on mobile to avoid WebView popup issues
    if (isApp || isMobile) {
      const redirectUri =
        typeof window !== "undefined"
          ? `${window.location.origin}/login`
          : "https://nutricore.id.vn/login";
      const stateParam = isApp ? "mobile_app" : "mobile_web";
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
        GOOGLE_CLIENT_ID,
      )}&redirect_uri=${encodeURIComponent(
        redirectUri,
      )}&response_type=token&scope=${encodeURIComponent(
        "openid email profile",
      )}&state=${stateParam}&prompt=select_account`;

      window.location.href = authUrl;
      return;
    }

    // On desktop web, standard popup mode works perfectly
    googleLogin();
  };

  const handleAvatarFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingAvatar(true);
    try {
      const compressed = await compressDataUrlImage(file, {
        maxDimension: 400,
        quality: 0.85,
        maxFileSizeBytes: 15 * 1024 * 1024,
        invalidTypeMessage:
          "Vui lòng chọn tệp định dạng hình ảnh (.jpg, .jpeg, .png, .webp)",
        maxSizeMessage: "Kích thước ảnh tối đa là 15MB",
        readErrorMessage: "Không thể đọc tệp hình ảnh",
        emptyFileMessage: "Tệp hình ảnh rỗng",
        loadErrorMessage: "Định dạng ảnh không hỗ trợ hoặc tệp bị lỗi",
        fallbackMaxResultLength: 2 * 1024 * 1024,
      });
      setAvatarUrl(compressed);
      toast.success("Đã tải ảnh đại diện HLV thành công!");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi tải ảnh đại diện";
      toast.error(msg);
    } finally {
      setIsProcessingAvatar(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (isProcessingAvatar) {
      toast.warning(
        "Ảnh đang được xử lý, vui lòng chờ trong giây lát...",
        "Đang nạp ảnh",
      );
      return;
    }

    setLoading(true);
    setPendingPtNotice(null);

    if (!email.trim() || !password) {
      toast.warning(
        "Vui lòng nhập đầy đủ địa chỉ Email và Mật khẩu.",
        "Thiếu thông tin",
      );
      setLoading(false);
      return;
    }

    if (authMode === "REGISTER") {
      if (!fullName.trim()) {
        toast.warning("Vui lòng nhập Họ và Tên của bạn.", "Thiếu thông tin");
        setLoading(false);
        return;
      }
      if (password.length < 6) {
        toast.warning(
          "Mật khẩu phải có độ dài tối thiểu 6 ký tự.",
          "Mật khẩu chưa an toàn",
        );
        setLoading(false);
        return;
      }
    }

    try {
      if (authMode === "LOGIN") {
        const response = await apiClient
          .post<AuthResponsePayload>("/auth/login", {
            email: email.trim(),
            password,
          })
          .catch((err: { response?: { data?: { message?: string } } }) => {
            throw new Error(
              err.response?.data?.message || "Sai email hoặc mật khẩu",
            );
          });
        const data = response.data;
        persistAuthSession(data);

        if (data.isPendingPtApproval) {
          const notice =
            "Tài khoản PT của bạn đã đăng ký thành công và đang chờ Admin kiểm duyệt trước khi truy cập giao diện PT!";
          setPendingPtNotice(notice);
          toast.info(
            "Tài khoản Huấn luyện viên đang chờ Admin phê duyệt!",
            "Thông báo",
          );
          setLoading(false);
          return;
        }

        toast.success(
          `Chào mừng ${data.user?.fullName || ""} quay trở lại!`,
          "Đăng nhập thành công",
        );

        handleRoleRedirect(data.user, router, redirectPath);
      } else {
        const payload = {
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          avatarUrl: avatarUrl.trim() || undefined,
          role,
          ...(role === "PT" && {
            experienceYears: Number(experienceYears) || 0,
            specialties: specialties.split(",").map((s) => s.trim()),
            bio,
          }),
        };

        const response = await apiClient
          .post<AuthResponsePayload>("/auth/register", payload)
          .catch((err: { response?: { data?: { message?: string } } }) => {
            throw new Error(
              err.response?.data?.message || "Không thể đăng ký tài khoản",
            );
          });
        const data = response.data;
        persistAuthSession(data);

        if (role === "PT") {
          const notice =
            "Đã gửi đơn đăng ký làm Huấn luyện viên PT! Hồ sơ của bạn đang chờ Admin kiểm duyệt.";
          setPendingPtNotice(notice);
          toast.success(
            "Đăng ký tài khoản HLV thành công! Vui lòng chờ ban quản trị phê duyệt hồ sơ.",
            "Đăng ký thành công",
          );
        } else {
          toast.success(
            "Tạo tài khoản Học viên thành công! Đang chuyển đến bước thiết lập hồ sơ...",
            "Đăng ký thành công",
          );
          const inviteTarget = isInvitePath(redirectPath)
            ? redirectPath
            : getPendingInvite();
          router.replace(
            inviteTarget
              ? `/onboarding?redirect=${encodeURIComponent(inviteTarget)}`
              : "/onboarding",
          );
        }
      }
    } catch (err: unknown) {
      toast.error(
        extractAuthErrorMessage(err),
        authMode === "LOGIN" ? "Đăng nhập thất bại" : "Đăng ký thất bại",
      );
    } finally {
      setLoading(false);
    }
  };

  const selectAuthMode = useCallback((mode: AuthMode) => {
    setAuthMode(mode);
    setPendingPtNotice(null);
  }, []);

  const toggleShowPassword = useCallback(() => {
    setShowPassword((prev) => !prev);
  }, []);

  return {
    authMode,
    selectAuthMode,
    role,
    setRole,
    fullName,
    setFullName,
    email,
    setEmail,
    password,
    setPassword,
    showPassword,
    toggleShowPassword,
    avatarUrl,
    setAvatarUrl,
    experienceYears,
    setExperienceYears,
    specialties,
    setSpecialties,
    bio,
    setBio,
    isProcessingAvatar,
    loading,
    pendingPtNotice,
    mobileAuthRedirectUrl,
    handleAvatarFile,
    handleSubmit,
    handleGoogleClick,
  };
}
