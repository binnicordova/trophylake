import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { getRepos } from '../../data';

type ErrorUtilsLike = {
  getGlobalHandler(): (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
};

let crashHandlerInstalled = false;

/**
 * Sends uncaught JS errors to CrashRepo, then on to the previous handler. `uncaught` tells the
 * Crashlytics adapter that the next handler in the chain (React Native Firebase's) reports it.
 */
function installCrashHandler() {
  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (crashHandlerInstalled || !errorUtils) return;
  crashHandlerInstalled = true;
  const previous = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error, isFatal) => {
    getRepos().crash.recordError(error, { fatal: Boolean(isFatal), uncaught: true });
    previous(error, isFatal);
  });
}

export function RootLayout() {
  useEffect(() => {
    installCrashHandler();
    const { config, auth, crash } = getRepos();
    // Offline-first: both work on bundled/local data and never block the first frame.
    config.refresh().catch((e: unknown) => crash.recordError(e, { during: 'config_refresh' }));
    auth.ensureUser().catch((e: unknown) => crash.recordError(e, { during: 'ensure_user' }));
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
