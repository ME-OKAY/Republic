import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { db } from '@/lib/firebase';
import { collection, addDoc } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { useLocation } from '@/contexts/LocationContext';
import { HeaderCard } from '@/components/ui/HeaderCard';

export default function NewCaseScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { scoutPath, scoutLevel } = useLocation();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentScopeId = scoutPath[scoutPath.length - 1]?.id || 'global';
  const currentScopeLabel = scoutPath[scoutPath.length - 1]?.label || 'Republic';

  const handleSubmit = async () => {
    if (!title.trim() || !description.trim()) {
      Alert.alert('Incomplete', 'Please provide a case objective and background details.');
      return;
    }

    if (!user) return;

    try {
      setIsSubmitting(true);
      const scope = { level: scoutLevel, id: currentScopeId, label: currentScopeLabel };
      
      await addDoc(collection(db, 'governance_tickets'), {
        branch: 'JUDICIARY',
        type: 'FILE_CASE',
        title: title.trim(),
        description: description.trim(),
        citizenId: user.id,
        citizenName: user.username || 'Citizen',
        geospatialScope: scope,
        status: 'PROPOSED',
        followers: [],
        followUpCount: 0,
        createdAt: Date.now()
      });

      import('expo-haptics').then(Haptics => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
      Alert.alert('Suit Filed', 'Your judicial suit has been filed. Presiding Elders will review the case for deliberation.');
      router.back();
    } catch (error) {
      console.error('Submission Error:', error);
      Alert.alert('Error', 'Could not file suit. Please check your connection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border, paddingTop: Math.max(insets.top, 20) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>File Judicial Suit</Text>
        <View style={{ width: 28 }} />
      </View>

      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView contentContainerStyle={styles.content}>
            <HeaderCard 
                icon="scale-balance" 
                title="JUDICIAL FILING" 
                subtitle={`Jurisdiction: ${currentScopeLabel.toUpperCase()}`}
            />

            <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textMuted }]}>CASE OBJECTIVE / TITLE</Text>
                <TextInput 
                    style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
                    placeholder="Brief objective of the suit..."
                    placeholderTextColor={theme.textMuted}
                    value={title}
                    onChangeText={setTitle}
                    maxLength={100}
                />
            </View>

            <View style={styles.formGroup}>
                <Text style={[styles.label, { color: theme.textMuted }]}>BACKGROUND & EVIDENCE</Text>
                <TextInput 
                    style={[styles.textArea, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
                    placeholder="Provide a detailed account of the conflict or reason for this filing..."
                    placeholderTextColor={theme.textMuted}
                    value={description}
                    onChangeText={setDescription}
                    multiline
                    numberOfLines={8}
                    textAlignVertical="top"
                />
            </View>

            <View style={[styles.infoCard, { backgroundColor: theme.secondary + '10', borderColor: theme.secondary + '30' }]}>
                <MaterialCommunityIcons name="gavel" size={20} color={theme.secondary} />
                <Text style={[styles.infoText, { color: theme.text }]}>
                    Filings are public record. A presiding elder will be assigned to deliberate or settle this suit based on Republic protocols.
                </Text>
            </View>

            <TouchableOpacity 
                style={[styles.submitBtn, { backgroundColor: theme.secondary, opacity: isSubmitting ? 0.7 : 1 }]}
                onPress={handleSubmit}
                disabled={isSubmitting}
            >
                {isSubmitting ? (
                    <Text style={[styles.submitText, { color: '#fff' }]}>FILING...</Text>
                ) : (
                    <>
                        <MaterialCommunityIcons name="file-document-outline" size={20} color="#fff" />
                        <Text style={[styles.submitText, { color: '#fff' }]}>FILE OFFICIAL SUIT</Text>
                    </>
                )}
            </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 15, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { padding: 5 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  content: { padding: 20 },
  formGroup: { marginBottom: 25 },
  label: { fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 8, marginLeft: 4 },
  input: { padding: 18, borderRadius: 16, borderWidth: 1, fontSize: 16, fontWeight: '600' },
  textArea: { padding: 18, borderRadius: 16, borderWidth: 1, fontSize: 15, lineHeight: 22, height: 200 },
  infoCard: { flexDirection: 'row', gap: 12, padding: 15, borderRadius: 16, borderWidth: 1, marginBottom: 30 },
  infoText: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '500' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20, borderRadius: 24, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 4 },
  submitText: { fontSize: 14, fontWeight: '900', letterSpacing: 1 }
});
