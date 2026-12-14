
import React, {
  useCallback,
  useEffect,
  useState,
} from 'react';

import { AuthPortal } from './components/AuthPortal.tsx';
import { CompanyPortal } from './components/company/CompanyPortal.tsx';

import {
  LandingPage,
  type PortalEntryMode,
} from './components/LandingPage.tsx';

import { ToastBanner } from './components/ui/SharedUI.tsx';
import { VendorPortal } from './components/vendor/VendorPortal.tsx';

import {
  setAuthToken,
  getAuthToken,
  apiFetch,
} from './lib/api.ts';

import type {
  AuthUser,
  CompanyProfile,
  VendorProfile,
} from './types.ts';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);

  const [authMode, setAuthMode] =
    useState<PortalEntryMode | null>(null);

  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Display toast messages
  const showToast = useCallback(
    (type: 'success' | 'error', message: string) => {
      setToast({ type, message });

      setTimeout(() => {
        setToast((curr) =>
          curr?.message === message ? null : curr,
        );
      }, 5000);
    },
    [],
  );

  // Restore the login session after refreshing the browser
  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      const token = getAuthToken();

      if (!token) {
        if (!cancelled) {
          setIsCheckingAuth(false);
        }
        return;
      }

      try {
        const response = await apiFetch<{ user: AuthUser }>(
          '/api/auth/me',
        );

        if (!cancelled) {
          setUser(response.user);
        }
      } catch (error) {
        console.error('Session restoration failed:', error);

        if (!cancelled) {
          setAuthToken(null, null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setIsCheckingAuth(false);
        }
      }
    };

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  // Logout
  const handleLogout = () => {
    setAuthToken(null, null);
    setUser(null);
    setAuthMode(null);

    showToast(
      'success',
      'You have been signed out.',
    );
  };

  // Show loading screen while checking authentication
  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="text-2xl font-bold text-slate-900">
            VendorPulse
          </div>

          <p className="text-sm text-slate-500 mt-2">
            Restoring your session...
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {user ? (
        user.role === 'COMPANY' ? (
          <CompanyPortal
            user={user}
            onUserProfileUpdate={(company: CompanyProfile) =>
              setUser((prev) =>
                prev
                  ? {
                      ...prev,
                      displayName: company.companyName,
                      profile: company,
                    }
                  : prev,
              )
            }
            onLogout={handleLogout}
            onToast={showToast}
          />
        ) : (
          <VendorPortal
            user={user}
            onUserProfileUpdate={(vendor: VendorProfile) =>
              setUser((prev) =>
                prev
                  ? {
                      ...prev,
                      displayName: vendor.vendorName,
                      profile: vendor,
                    }
                  : prev,
              )
            }
            onLogout={handleLogout}
            onToast={showToast}
          />
        )
      ) : authMode ? (
        <AuthPortal
          initialMode={authMode}
          onBack={() => setAuthMode(null)}
          onAuthenticated={(loggedInUser) => {
            setUser(loggedInUser);
            setAuthMode(null);

            showToast(
              'success',
              `Welcome back, ${loggedInUser.displayName}.`,
            );
          }}
        />
      ) : (
        <LandingPage
          onOpenAuth={(mode) => setAuthMode(mode)}
        />
      )}

      <ToastBanner
        toast={toast}
        onDismiss={() => setToast(null)}
      />
    </>
  );
}
