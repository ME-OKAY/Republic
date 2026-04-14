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

export default function ProposalDetailScreen() {
  const { id } = useLocalSearchParams();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  
  const [decision, setDecision] = useState<'YEA' | 'NAY' | null>(null);
  const [proposal, setProposal] = useState<any>(null);

  useEffect(() => {
    if (!id) return;
    return onSnapshot(doc(db, 'governance_tickets', id as string), (snap) => {
      setProposal(snap.exists() ? { ...snap.data(), id: snap.id } : null);
    });
  }, [id]);

  const handleDelete = async (isTermination: boolean) => {
    Alert.alert(
        isTermination ? 'Terminate Proposal' : 'Withdraw Proposal',
        isTermination 
            ? 'As a high-ranking leader, you are permanently terminating this proposal. Proceed?'
            : 'Are you sure you want to withdraw this law proposal? This action is permanent.',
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

  if (!proposal) return <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}><Text style={{ color: theme.textMuted }}>Loading Proposal...</Text></View>;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border, paddingTop: Math.max(insets.top, 20) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {(proposal.title || 'Proposal').toUpperCase()}
        </Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.statusBanner, { backgroundColor: (proposal.status === 'Passed' || proposal.status === 'ACTIVE') ? theme.success + '20' : theme.primary + '20' }]}>
            <Text style={{ color: (proposal.status === 'Passed' || proposal.status === 'ACTIVE') ? theme.success : theme.primary, fontWeight: 'bold' }}>
                STATUS: {proposal.status.toUpperCase()}
            </Text>
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{proposal.title}</Text>
        <View style={styles.metaRow}>
            <Text style={[styles.metaText, { color: theme.textMuted }]}>By {proposal.citizenName}</Text>
            <Text style={[styles.metaText, { color: theme.textMuted }]}>{new Date(proposal.createdAt).toLocaleDateString()}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Legislative Intent</Text>
            <Text style={[styles.bodyText, { color: theme.text }]}>{proposal.description}</Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Authority Tally</Text>
            <View style={styles.tallyBar}>
                <View style={[styles.yeaFill, { width: `${proposal.yea || 50}%`, backgroundColor: theme.success }]} />
                <View style={[styles.nayFill, { width: `${proposal.nay || 50}%`, backgroundColor: theme.error }]} />
            </View>
            <View style={styles.tallyLabels}>
                <View style={{ alignItems: 'flex-start' }}>
                    <Text style={[styles.tallyVal, { color: theme.success }]}>{proposal.yea || 0}%</Text>
                    <Text style={[styles.tallyLabel, { color: theme.textMuted }]}>IN FAVOR</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.tallyVal, { color: theme.error }]}>{proposal.nay || 0}%</Text>
                    <Text style={[styles.tallyLabel, { color: theme.textMuted }]}>AGAINST</Text>
                </View>
            </View>

            <View style={[styles.voteActions, { marginTop: 30 }]}>
                <TouchableOpacity 
                    onPress={() => setDecision('YEA')}
                    style={[styles.voteBtn, { borderColor: theme.success, backgroundColor: decision === 'YEA' ? theme.success : 'transparent', flex: 1, padding: 15, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }]}
                >
                    <MaterialCommunityIcons name="check" size={24} color={decision === 'YEA' ? '#fff' : theme.success} />
                    <Text style={{ color: decision === 'YEA' ? '#fff' : theme.success, fontWeight: '800' }}>SUPPORT</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                    onPress={() => setDecision('NAY')}
                    style={[styles.voteBtn, { borderColor: theme.error, backgroundColor: decision === 'NAY' ? theme.error : 'transparent', flex: 1, padding: 15, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }]}
                >
                    <MaterialCommunityIcons name="close" size={24} color={decision === 'NAY' ? '#fff' : theme.error} />
                    <Text style={{ color: decision === 'NAY' ? '#fff' : theme.error, fontWeight: '800' }}>OPPOSE</Text>
                </TouchableOpacity>
            </View>

            <Text style={[styles.voteInstruction, { color: theme.textMuted, marginTop: 15, textAlign: 'center', fontSize: 12 }]}>
                Submit your official stance on this legislative intent.
            </Text>
        </View>

        {((proposal.citizenId === user?.id && (Date.now() - (proposal.createdAt || 0) < 3600000)) || (user && user.rank! <= 4)) && (
            <TouchableOpacity 
                style={[styles.actionBtn, { backgroundColor: theme.error + '10', borderColor: theme.error, marginTop: 10, padding: 18, borderRadius: 20, borderWidth: 1, flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 30 }]}
                onPress={() => handleDelete(user?.rank! <= 4)}
            >
                <MaterialCommunityIcons name="trash-can-outline" size={20} color={theme.error} />
                <Text style={{ color: theme.error, fontWeight: '900', letterSpacing: 1 }}>
                    {user?.rank! <= 4 ? 'TERMINATE PROPOSAL' : 'WITHDRAW PROPOSAL'}
                </Text>
            </TouchableOpacity>
        )}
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
  statusBanner: { padding: 12, borderRadius: 12, marginBottom: 20, alignItems: 'center' },
  title: { fontSize: 26, fontWeight: '900', marginBottom: 10, letterSpacing: -0.5 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 25 },
  metaText: { fontSize: 12, fontWeight: '600' },
  card: { padding: 20, borderRadius: 24, borderWidth: 1, marginBottom: 20 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 15 },
  bodyText: { fontSize: 15, lineHeight: 24 },
  tallyBar: { height: 16, borderRadius: 8, flexDirection: 'row', overflow: 'hidden', marginBottom: 15 },
  yeaFill: { height: '100%' },
  nayFill: { height: '100%' },
  tallyLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  tallyVal: { fontSize: 24, fontWeight: '900' },
  tallyLabel: { fontSize: 10, fontWeight: '800', marginTop: 2 },
  voteActions: { flexDirection: 'row', gap: 12, marginTop: 10 },
  voteBtn: {},
  voteBtnText: {},
  voteInstruction: {},
  actionBtn: {},
  actionRow: {}
});
