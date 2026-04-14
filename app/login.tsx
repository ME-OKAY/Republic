import { useState } from 'react';
import { StyleSheet, View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ImageBackground, ActivityIndicator, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [isBusy, setIsBusy] = useState(false);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: '730296420608-31pjq8r4chlmp608gfh0osu9h97jqt9c.apps.googleusercontent.com',
    androidClientId: '730296420608-31pjq8r4chlmp608gfh0osu9h97jqt9c.apps.googleusercontent.com', // Required for Android initialization
  });

  const { theme } = useTheme();
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (response?.type === 'success') {
      const { id_token } = response.params;
      handleGoogleAuth(id_token);
    }
  }, [response]);

  const handleGoogleAuth = async (idToken: string) => {
    setIsBusy(true);
    try {
      await signInWithGoogle(idToken);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error: any) {
      Alert.alert('Google Login failed', 'We could not connect to your Google account.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAuth = async () => {
    if (!email || !password || (!isLogin && !username)) {
      Alert.alert('Incomplete', 'Please fill in all the details.');
      return;
    }

    setIsBusy(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    
    try {
      if (isLogin) {
        await signIn(email, password);
      } else {
        await signUp(email, username, password);
      }
    } catch (error: any) {
      Alert.alert('Login error', 'Please check your details and try again.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSocialLogin = (platform: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (platform === 'Google') {
        promptAsync();
    } else {
        Alert.alert(
            'Coming Soon',
            `Logging in with ${platform} is not ready yet.`
        );
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : undefined} 
            style={styles.content}
        >
            <View style={styles.formContainer}>
                {/* Header Section */}
                <View style={styles.headerContainer}>
                    <View style={[styles.logoPlaceholder, { backgroundColor: theme.primary, shadowColor: theme.primary }]}>
                        <MaterialCommunityIcons name="pillar" size={40} color={theme.primaryText} />
                    </View>
                    <Text style={[styles.title, { color: theme.text }]}>RE PUBLIC</Text>
                    <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                        {isLogin ? 'Welcome back!' : 'Join our community.'}
                    </Text>
                </View>

                {/* Form Card */}
                <View style={[styles.glassCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    {!isLogin && (
                        <View style={styles.inputWrapper}>
                            <MaterialCommunityIcons name="account-outline" size={20} color={theme.textMuted} style={styles.inputIcon} />
                            <TextInput
                                style={[styles.input, { color: theme.text }]}
                                placeholder="Username"
                                placeholderTextColor={theme.textMuted}
                                value={username}
                                onChangeText={setUsername}
                            />
                        </View>
                    )}

                    <View style={styles.inputWrapper}>
                        <MaterialCommunityIcons name="email-outline" size={20} color={theme.textMuted} style={styles.inputIcon} />
                        <TextInput
                            style={[styles.input, { color: theme.text }]}
                            placeholder="Email Address"
                            placeholderTextColor={theme.textMuted}
                            value={email}
                            onChangeText={setEmail}
                            autoCapitalize="none"
                            keyboardType="email-address"
                        />
                    </View>
                    
                    <View style={styles.inputWrapper}>
                        <MaterialCommunityIcons name="lock-outline" size={20} color={theme.textMuted} style={styles.inputIcon} />
                        <TextInput
                            style={[styles.input, { color: theme.text }]}
                            placeholder="Password"
                            placeholderTextColor={theme.textMuted}
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                        />
                    </View>

                    {isLogin && (
                        <TouchableOpacity 
                            style={styles.forgotPassword}
                            onPress={() => Alert.alert('Forgot Password?', 'Please contact support to reset your account.')}
                        >
                            <Text style={[styles.forgotText, { color: theme.primary }]}>Forgot Password?</Text>
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity 
                        style={[styles.button, { backgroundColor: theme.primary, opacity: isBusy ? 0.7 : 1 }]} 
                        onPress={handleAuth}
                        disabled={isBusy}
                    >
                        {isBusy ? (
                            <ActivityIndicator color={theme.primaryText} />
                        ) : (
                            <Text style={[styles.buttonText, { color: theme.primaryText }]}>
                                {isLogin ? 'LOG IN' : 'SIGN UP'}
                            </Text>
                        )}
                    </TouchableOpacity>
                </View>

                {/* Social Login Section */}
                <View style={styles.socialSection}>
                    <View style={styles.dividerRow}>
                        <View style={[styles.divider, { backgroundColor: theme.border }]} />
                        <Text style={[styles.dividerText, { color: theme.textMuted }]}>OR USE</Text>
                        <View style={[styles.divider, { backgroundColor: theme.border }]} />
                    </View>

                    <View style={styles.socialButtons}>
                        <TouchableOpacity 
                            style={[styles.socialBtn, { borderColor: theme.border, opacity: !request ? 0.5 : 1 }]} 
                            onPress={() => handleSocialLogin('Google')}
                            disabled={!request}
                        >
                            <MaterialCommunityIcons name="google" size={24} color={theme.text} />
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Switch Button */}
                <TouchableOpacity 
                    style={styles.switchButton} 
                    onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setIsLogin(!isLogin);
                    }}
                >
                    <Text style={styles.switchText}>
                        <Text style={{ color: theme.textMuted }}>
                        {isLogin ? "No account? " : "Have an account? "}
                        </Text>
                        <Text style={[styles.linkText, { color: theme.primary }]}>
                            {isLogin ? 'Sign up' : 'Log in'}
                        </Text>
                    </Text>
                </TouchableOpacity>
            </View>
        </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1 },
  formContainer: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, maxWidth: 450, width: '100%', alignSelf: 'center' },
  headerContainer: { alignItems: 'center', marginBottom: 32 },
  logoPlaceholder: { width: 72, height: 72, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginBottom: 20, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 8 },
  title: { fontSize: 32, fontWeight: '900', marginBottom: 8, letterSpacing: 2, textAlign: 'center' },
  subtitle: { fontSize: 14, fontWeight: '500', opacity: 0.7 },
  
  glassCard: { padding: 20, borderRadius: 28, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.08, shadowRadius: 32, elevation: 4 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(128,128,128,0.05)', borderRadius: 14, marginBottom: 12, borderBottomWidth: 0 },
  inputIcon: { marginLeft: 14 },
  input: { flex: 1, padding: 14, fontSize: 15, fontWeight: '500' },
  
  forgotPassword: { alignSelf: 'flex-end', marginBottom: 16 },
  forgotText: { fontSize: 12, fontWeight: '700' },
  
  button: { borderRadius: 14, padding: 16, alignItems: 'center', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.1, shadowRadius: 12, elevation: 3 },
  buttonText: { fontWeight: '900', fontSize: 14, letterSpacing: 1 },
  
  socialSection: { marginTop: 32 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  divider: { flex: 1, height: 1, opacity: 0.3 },
  dividerText: { marginHorizontal: 12, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  socialButtons: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  socialBtn: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(128,128,128,0.05)' },
  
  switchButton: { marginTop: 32, alignItems: 'center' },
  switchText: { fontSize: 13, fontWeight: '600' },
  linkText: { fontWeight: '800' },
});
