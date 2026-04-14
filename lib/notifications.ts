import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// EXPO GO GUARD: Dynamic initialization to prevent crashes on Android SDK 53
// Remote push notifications are no longer supported in the default Expo Go app.
if (Constants.appOwnership !== 'expo' || Platform.OS !== 'android') {
    try {
        const Notifications = require('expo-notifications');
        Notifications.setNotificationHandler({
            handleNotification: async () => ({
                shouldShowAlert: true,
                shouldPlaySound: true,
                shouldSetBadge: false,
                shouldShowBanner: true,
                shouldShowList: true,
            }),
        });
    } catch (e) {
        console.warn('Notifications initialization bypassed or failed:', e);
    }
}

/**
 * Registers the device for push notifications and returns the token.
 * Dynamically requires expo-notifications to avoid Expo Go Android crashes.
 */
export async function registerForPushNotificationsAsync() {
  if (Constants.appOwnership === 'expo' && Platform.OS === 'android') {
    return null;
  }

  if (Platform.OS === 'web') return null;

  try {
    const Notifications = require('expo-notifications');

    if (Device.isDevice) {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') return null;

      const projectId = Constants.expoConfig?.extra?.eas?.projectId || '2f681785-18f6-45df-82d8-128f39982f63';
      const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;

      // Setup Android channel dynamically
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
            name: 'default',
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#FF231F7C',
        });
      }

      return token;
    }
  } catch (e) {
    // Silence error to keep the app running in Expo Go
    return null;
  }

  return null;
}

/**
 * Sends a push notification via Expo Push API.
 */
export async function sendPushNotification(expoPushToken: string, title: string, body: string, data = {}) {
  const message = {
    to: expoPushToken,
    sound: 'default',
    title,
    body,
    data,
  };

  await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(message),
  });
}
