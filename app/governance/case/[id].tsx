import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { deleteTicket } from '@/lib/governanceUtils';

export default function CaseDetailScreen() {
  const { id } = useLocalSearchParams();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [caseData, setCaseData] = useState<any>(null);

  useEffect(() => {
    if (!id) return;
    return onSnapshot(doc(db, 'governance_tickets', id as string), (snap) => {
      setCaseData(snap.exists() ? { ...snap.data(), id: snap.id } : null);
    });
  }, [id]);

  const handleDelete = async (isTermination: boolean) => {
    Alert.alert(
        isTermination ? 'Terminate Case' : 'Withdraw Case',
        isTermination 
            ? 'As a high-ranking leader, you are permanently terminating this case. Proceed?'
            : 'Are you sure you want to withdraw this case? This action is permanent.',
        [
            { text: 'Cancel', style: 'cancel' },
            { 
                text: isTermination ? 'Terminate' : 'Withdraw', 
                style: 'destructive',
                onPress: async () => {
                    await deleteTicket(id as string);
                    router.back();
                }
            }
        ]
    );
  };

  if (!caseData) return <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}><Text style={{ color: theme.textMuted }}>Loading Case Details...</Text></View>;


  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border, paddingTop: Math.max(insets.top, 20) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {(caseData.title || 'Judicial Case').toUpperCase()}
        </Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.urgencyBadge, { backgroundColor: theme.warning + '20' }]}>
            <Text style={{ color: theme.warning, fontWeight: 'bold', fontSize: 10 }}>
                STATUS: {caseData.status}
            </Text>
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{caseData.title}</Text>
        <Text style={[styles.filedBy, { color: theme.textMuted }]}>Filed by {caseData.citizenName}</Text>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Case Description</Text>
            <Text style={[styles.bodyText, { color: theme.text }]}>{caseData.description}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Presiding Elder</Text>
            {caseData.assignedToName ? (
                <View style={styles.elderRow}>
                    <MaterialCommunityIcons name="account-tie-outline" size={20} color={theme.primary} />
                    <Text style={[styles.elderName, { color: theme.text }]}>{caseData.assignedToName}</Text>
                    <View style={[styles.verdictBadge, { backgroundColor: theme.success + '15' }]}>
                        <Text style={{ color: theme.success, fontSize: 10, fontWeight: '700' }}>ASSIGNED</Text>
                    </View>
                </View>
            ) : (
                <Text style={{ color: theme.textMuted, fontSize: 14 }}>Awaiting Elder assignment...</Text>
            )}
        </View>


        <View style={styles.actionRow}>
            <TouchableOpacity 
                style={[styles.actionBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
                onPress={() => Alert.alert('Evidence Repository', `Displaying ${caseData.evidenceCount} securely hashed biometric logs and spatial recordings...`)}
            >
                <MaterialCommunityIcons name="folder-outline" size={20} color={theme.text} />
                <Text style={[styles.btnText, { color: theme.text }]}>VIEW EVIDENCE ({caseData.evidenceCount})</Text>
            </TouchableOpacity>

            {((caseData.citizenId === user?.id && (Date.now() - (caseData.createdAt || 0) < 3600000)) || (user && user.rank! <= 4)) && (
                <TouchableOpacity 
                    style={[styles.actionBtn, { backgroundColor: theme.error + '10', borderColor: theme.error, marginTop: 15 }]}
                    onPress={() => handleDelete(user?.rank! <= 4)}
                >
                    <MaterialCommunityIcons name="trash-can-outline" size={20} color={theme.error} />
                    <Text style={[styles.btnText, { color: theme.error }]}>
                        {user?.rank! <= 4 ? 'TERMINATE PROTOCOL' : 'WITHDRAW CASE'}
                    </Text>
                </TouchableOpacity>
            )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingBottom: 15, borderBottomWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: { padding: 5 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  content: { padding: 20 },
  urgencyBadge: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, marginBottom: 15 },
  title: { fontSize: 26, fontWeight: '900', marginBottom: 10, letterSpacing: -0.5 },
  filedBy: { fontSize: 13, fontWeight: '600', marginBottom: 25 },
  card: { padding: 25, borderRadius: 28, borderWidth: 1, marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 15 },
  bodyText: { fontSize: 15, lineHeight: 24 },
  elderRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 15, gap: 12 },
  elderName: { flex: 1, fontSize: 14, fontWeight: '700' },
  verdictBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  actionRow: { marginTop: 10 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20, borderRadius: 24, borderWidth: 1 },
  btnText: { fontWeight: '900', letterSpacing: 0.5 }
});
