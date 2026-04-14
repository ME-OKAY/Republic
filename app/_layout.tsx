import { View, Text, AppState } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import 'react-native-get-random-values';
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { LocationProvider } from '@/contexts/LocationContext';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '@/contexts/ThemeContext';

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { isAuthenticated, isLoading, user } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { theme } = useTheme();

  useEffect(() => {
    if (!user?.id) return;
    updateDoc(doc(db, 'users', user.id), { isOnline: true }).catch(() => {});
    const subscription = AppState.addEventListener('change', next => {
      updateDoc(doc(db, 'users', user.id), { isOnline: next === 'active' }).catch(() => {});
    });
    return () => {
      subscription.remove();
      updateDoc(doc(db, 'users', user.id), { isOnline: false }).catch(() => {});
    };
  }, [user?.id]);

  useEffect(() => {
    if (isLoading) return;

    // Hide splash screen once loading is complete
    SplashScreen.hideAsync();

    const inAuthGroup = segments[0] === '(tabs)';

    if (!isAuthenticated && inAuthGroup) {
      router.replace('/login');
    } else if (isAuthenticated && segments[0] === 'login') {
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isLoading, segments]);

  return (
    <NavThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={['bottom', 'left', 'right']}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="governance" />
        </Stack>
      </SafeAreaView>
      <StatusBar style="auto" />
    </NavThemeProvider>
  );
}

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <LocationProvider>
            <RootLayoutNav />
          </LocationProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
