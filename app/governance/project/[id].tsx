import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { db } from '@/lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { deleteTicket } from '@/lib/governanceUtils';

export default function ProjectDetailScreen() {
  const { id } = useLocalSearchParams();
  const { theme } = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [project, setProject] = useState<any>(null);
  const [contributed, setContributed] = useState(false);

  useEffect(() => {
    if (!id) return;
    return onSnapshot(doc(db, 'governance_tickets', id as string), (snap) => {
      setProject(snap.exists() ? { ...snap.data(), id: snap.id } : null);
    });
  }, [id]);

  const handleDelete = async (isTermination: boolean) => {
    Alert.alert(
        isTermination ? 'Terminate Project' : 'Withdraw Proposal',
        isTermination 
            ? 'As a high-ranking leader, you are permanently terminating this project proposal. Proceed?'
            : 'Are you sure you want to withdraw this proposal? This action is permanent.',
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

  if (!project) return <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}><Text style={{ color: theme.textMuted }}>Loading Proposal...</Text></View>;


  const progress = project.raised ? (project.raised / project.goal) * 100 : 0;
  
  const handleContribute = () => {
      Alert.alert('Protocol Action', 'Contributions for this citizen proposal are pending executive authorization.');
  };


  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border, paddingTop: Math.max(insets.top, 20) }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <MaterialCommunityIcons name="chevron-left" size={28} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {(project?.title || 'Project').toUpperCase()}
        </Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.typeBadge, { backgroundColor: theme.primary + '15' }]}>
            <Text style={{ color: theme.primary, fontWeight: 'bold', fontSize: 10 }}>STATUS: {project.status}</Text>
        </View>

        <Text style={[styles.title, { color: theme.text }]}>{project.title}</Text>
        <Text style={[styles.author, { color: theme.textMuted, marginBottom: 10 }]}>Proposed by {project.citizenName}</Text>
        <Text style={[styles.desc, { color: theme.text }]}>{project.description}</Text>

        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.fundingHeader}>
                <View>
                    <Text style={[styles.raisedLabel, { color: theme.textMuted }]}>EXECUTOR</Text>
                    <Text style={[styles.raisedVal, { color: theme.text, fontSize: 18 }]}>{project.assignedToName || 'Awaiting Assignment'}</Text>
                </View>

                <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.goalLabel, { color: theme.textMuted }]}>SCOPE</Text>
                    <Text style={[styles.goalVal, { color: theme.text }]}>{project.geospatialScope?.label}</Text>
                </View>
            </View>

            <View style={styles.statsRow}>
                <View style={styles.statItem}>
                    <Text style={[styles.statVal, { color: theme.text }]}>{project.followUpCount || 0}</Text>
                    <Text style={[styles.statLabel, { color: theme.textMuted }]}>INQUIRIES</Text>
                </View>
                <View style={styles.statItem}>
                    <Text style={[styles.statVal, { color: theme.text }]}>-</Text>
                    <Text style={[styles.statLabel, { color: theme.textMuted }]}>DEADLINE</Text>
                </View>
            </View>
        </View>


        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Implementation Milestones</Text>
            {project.milestones?.map((m: any, i: number) => (
                <View key={i} style={styles.milestoneRow}>
                    <MaterialCommunityIcons 
                        name={m.status === 'Completed' ? "check-circle" : m.status === 'In Progress' ? "clock-outline" : "circle-outline"} 
                        size={20} 
                        color={m.status === 'Completed' ? theme.success : m.status === 'In Progress' ? theme.primary : theme.textMuted} 
                    />
                    <Text style={[styles.milestoneLabel, { color: theme.text }]}>{m.label}</Text>
                    <Text style={[styles.milestoneStatus, { color: m.status === 'Completed' ? theme.success : theme.textMuted }]}>{m.status}</Text>
                </View>
            ))}
        </View>

        <TouchableOpacity 
            style={[styles.actionBtn, { backgroundColor: theme.primary, opacity: contributed ? 0.6 : 1 }]}
            onPress={handleContribute}
            disabled={contributed}
        >
            <Text style={{ color: theme.primaryText, fontWeight: '900', letterSpacing: 1 }}>{contributed ? 'CONTRIBUTED 500 CREDITS' : 'CONTRIBUTE 500 CREDITS'}</Text>
        </TouchableOpacity>
        {((project.citizenId === user?.id && (Date.now() - (project.createdAt || 0) < 3600000)) || (user && user.rank! <= 4)) && (
            <TouchableOpacity 
                style={[styles.actionBtn, { backgroundColor: theme.error + '10', borderColor: theme.error, marginTop: 40, padding: 18, borderRadius: 20, borderWidth: 1, flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 20 }]}
                onPress={() => handleDelete(user?.rank! <= 4)}
            >
                <MaterialCommunityIcons name="trash-can-outline" size={20} color={theme.error} />
                <Text style={{ color: theme.error, fontWeight: '900', letterSpacing: 1 }}>
                    {user?.rank! <= 4 ? 'TERMINATE PROJECT' : 'WITHDRAW PROPOSAL'}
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
  typeBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, marginBottom: 12 },
  title: { fontSize: 28, fontWeight: '900', marginBottom: 15, letterSpacing: -0.5 },
  author: { fontSize: 12, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  desc: { fontSize: 15, lineHeight: 24, marginBottom: 25 },
  card: { padding: 25, borderRadius: 28, borderWidth: 1, marginBottom: 20 },
  fundingHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 20 },
  raisedLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
  raisedVal: { fontSize: 28, fontWeight: '900' },
  goalLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 4 },
  goalVal: { fontSize: 18, fontWeight: '800' },
  progressBarBg: { height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden', marginBottom: 25 },
  progressBarFill: { height: '100%', borderRadius: 6 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', paddingTop: 20 },
  statItem: { alignItems: 'center' },
  statVal: { fontSize: 18, fontWeight: '900' },
  statLabel: { fontSize: 10, fontWeight: '800', marginTop: 4 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 20 },
  milestoneRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 15, gap: 12 },
  milestoneLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
  milestoneStatus: { fontSize: 12, fontWeight: '700' },
  actionBtn: { padding: 20, borderRadius: 24, alignItems: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.2, shadowRadius: 20, elevation: 5 }
});
