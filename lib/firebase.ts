import { initializeApp, getApp, getApps } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
// @ts-ignore - Ignore false positive missing type for getReactNativePersistence
import { initializeAuth, getReactNativePersistence, getAuth } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * PRODUCTION FIREBASE CONFIGURATION
 */
const firebaseConfig = {
  apiKey: "AIzaSyBq0Qbq0bnnveqQtoNQor8l2GeVK0JHjso",
  authDomain: "republic-f55d3.firebaseapp.com",
  projectId: "republic-f55d3",
  storageBucket: "republic-f55d3.firebasestorage.app",
  messagingSenderId: "730296420608",
  appId: "1:730296420608:android:f649261f089f6886184be5"
};

// Initialize Firebase App
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore
export const db = getFirestore(app);

// Initialize Auth with Persistence (Ensuring we stay signed in)
let firebaseAuth;
try {
  // Try to recover existing auth or initialize with persistence
  firebaseAuth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage)
  });
} catch (e) {
  // If already initialized (common in HMR), grab the existing one
  firebaseAuth = getAuth(app);
}

export const auth = firebaseAuth;
export default app;
