import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}
