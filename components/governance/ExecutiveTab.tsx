import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Dimensions, Alert } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, where, doc, updateDoc, addDoc } from 'firebase/firestore';
import { useLocation } from '@/contexts/LocationContext';
import { useAuth } from '@/contexts/AuthContext';
import { toggleFollowTicket, applyForRoleInTicket, updateTicketStatus, getSubLeaders, deleteTicket } from '@/lib/governanceUtils';

const { width } = Dimensions.get('window');

export default function ExecutiveTab({ isVisible }: { isVisible: boolean }) {
  const { theme } = useTheme();
  const { user: authUser } = useAuth();
  const router = useRouter();

  // Public Governance Tickets
  const [followedDevelopments, setFollowedDevelopments] = useState<any[]>([]);
  const [publicDevelopments, setPublicDevelopments] = useState<any[]>([]);
  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [subLeaders, setSubLeaders] = useState<any[]>([]);
  const [showAssignModal, setShowAssignModal] = useState<string | null>(null);
  const [repoModalVisible, setRepoModalVisible] = useState(false);

  const { scoutPath, scoutLevel } = useLocation();
  const currentScopeId = scoutPath[scoutPath.length - 1]?.id || 'global';
  const currentScopeLabel = scoutPath[scoutPath.length - 1]?.label || 'Republic';

  useEffect(() => {
    if (!isVisible) return;
    
    // Handle Public Tickets
    const unsubTickets = onSnapshot(query(collection(db, 'governance_tickets'), where('branch', '==', 'EXECUTIVE')), (snap) => {
        const all = snap.docs.map(d => ({ ...d.data(), id: d.id }));
        const currentId = authUser?.id;
        
        // Filter followed vs public
        setFollowedDevelopments(all.filter((t: any) => t.followers?.includes(currentId)));
        setPublicDevelopments(all.filter((t: any) => !t.followers?.includes(currentId)));
        
        // Filter personal
        setMyTickets(all.filter((t: any) => t.citizenId === currentId));
    }, (err) => {
        console.error("Executive Tickets Error:", err);
    });

    // Populate sub-leaders if leader
    if (authUser && authUser.rank! <= 4) {
        getSubLeaders(authUser.rank).then(setSubLeaders);
    }

    return () => {
        unsubTickets();
    };
  }, [isVisible, currentScopeId, authUser?.id, authUser?.rank]);

  const handleToggleFollow = async (ticketId: string) => {
      if (!authUser) return;
      await toggleFollowTicket(ticketId, authUser.id);
      import('expo-haptics').then(Haptics => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
  };

  const handleApplyRole = (ticketId: string) => {
      Alert.prompt(
          'Apply for Role',
          'What executive or operational role would you like to apply for in this development?',
          [
              { text: 'Cancel', style: 'cancel' },
              { 
                text: 'Apply', 
                onPress: async (roleName) => {
                    if (roleName && authUser) {
                        await applyForRoleInTicket(ticketId, authUser.id, authUser.username || 'Citizen', roleName);
                        Alert.alert('Success', 'Your application has been received and routed to current leadership.');
                    }
                }
              }
          ]
      );
  };

  const handlePublicSubmission = () => {
      router.push('/governance/project/new');
  };

  const handleDeleteTicket = async (ticketId: string, isTermination: boolean) => {
    Alert.alert(
        isTermination ? 'Terminate Proposal' : 'Withdraw Proposal',
        isTermination 
            ? 'As a high-ranking leader, you are removing this from the public list. This action is irreversible. Proceed?'
            : 'You are withdrawing this proposal. This action is permanent and can only be done within 1 hour of submission. Proceed?',
        [
            { text: 'Cancel', style: 'cancel' },
            { 
              text: isTermination ? 'Terminate' : 'Withdraw', 
              style: 'destructive',
              onPress: async () => {
                await deleteTicket(ticketId);
                Alert.alert('Protocol Updated', 'Official record has been modified.');
                import('expo-haptics').then(Haptics => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
              }
            }
        ]
    );
  };

  const handleNudge = async (ticket: any) => {
      await updateDoc(doc(db, 'governance_tickets', ticket.id), {
          followUpCount: (ticket.followUpCount || 0) + 1,
          lastFollowUp: Date.now()
      });
      Alert.alert('Protocol Nudge', 'You have alerted current leadership to this proposal.');
  };

  const isTopLeader = authUser && authUser.rank! <= 4;

  const renderDevCard = (ticket: any, isFollowed: boolean) => (
    <TouchableOpacity 
        key={ticket.id} 
        style={[styles.ticketCard, { backgroundColor: theme.card, borderColor: theme.border }]}
        onPress={() => router.push(`/governance/project/${ticket.id}`)}
    >
        <View style={{ flex: 1 }}>
            <Text style={[styles.ticketTitle, { color: theme.text }]}>{ticket.title}</Text>
            <Text style={[styles.ticketMeta, { color: theme.textMuted }]}>
                {ticket.followers?.length || 0} FOLLOWING • STATUS: {ticket.status}
            </Text>
        </View>
        <View style={styles.ticketActions}>
            <TouchableOpacity 
                style={[styles.miniBtn, { backgroundColor: isFollowed ? theme.primary : theme.primary + '20' }]}
                onPress={(e) => {
                    e.stopPropagation();
                    handleToggleFollow(ticket.id);
                }}
            >
                <MaterialCommunityIcons 
                    name={isFollowed ? "bookmark" : "bookmark-outline"} 
                    size={16} 
                    color={isFollowed ? theme.primaryText : theme.primary} 
                />
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.miniBtn, { backgroundColor: theme.secondary + '20' }]}
                onPress={(e) => {
                    e.stopPropagation();
                    handleApplyRole(ticket.id);
                }}
            >
                <MaterialCommunityIcons name="account-plus-outline" size={16} color={theme.secondary} />
            </TouchableOpacity>
            {isTopLeader && (
                <TouchableOpacity 
                    style={[styles.miniBtn, { backgroundColor: theme.primary + '20' }]}
                    onPress={(e) => {
                        e.stopPropagation();
                        setShowAssignModal(ticket.id);
                    }}
                >
                    <MaterialCommunityIcons name="account-search" size={16} color={theme.primary} />
                </TouchableOpacity>
            )}
            {isTopLeader && (
                <TouchableOpacity 
                    style={[styles.miniBtn, { backgroundColor: theme.error + '20' }]}
                    onPress={(e) => {
                        e.stopPropagation();
                        handleDeleteTicket(ticket.id, true);
                    }}
                >
                    <MaterialCommunityIcons name="trash-can-outline" size={16} color={theme.error} />
                </TouchableOpacity>
            )}
        </View>
    </TouchableOpacity>
  );

  return (
    <ScrollView 
        style={[styles.container, { display: isVisible ? 'flex' : 'none' }]} 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
    >
        {/* Action Center */}
        <View style={[styles.actionCenter, { backgroundColor: theme.primary + '10', borderColor: theme.primary + '30' }]}>
            <Text style={[styles.actionCenterTitle, { color: theme.text }]}>Executive Proposals</Text>
            <TouchableOpacity 
                onPress={handlePublicSubmission} 
                style={[styles.actionBtn, { backgroundColor: theme.primary }]}
            >
                <MaterialCommunityIcons name="office-building-plus" size={20} color={theme.primaryText} />
                <Text style={[styles.actionBtnText, { color: theme.primaryText }]}>PROPOSE DEVELOPMENT</Text>
            </TouchableOpacity>
        </View>

        {/* 1. Followed Developments */}
        {followedDevelopments.length > 0 && (
            <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Following</Text>
                {followedDevelopments.map(ticket => renderDevCard(ticket, true))}
            </View>
        )}

        {/* 2. Public Developments */}
        <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Proposed Developments</Text>
            {publicDevelopments.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 14 }}>No developmental proposals found in this district.</Text>
            ) : (
                publicDevelopments.map(ticket => renderDevCard(ticket, false))
            )}
        </View>

        {/* 3. My Submissions */}
        {myTickets.length > 0 && (
            <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>My Proposals</Text>
                {myTickets.map(ticket => (
                    <TouchableOpacity 
                        key={ticket.id} 
                        style={[styles.ticketCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                        onPress={() => router.push(`/governance/project/${ticket.id}`)}
                    >
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.ticketTitle, { color: theme.text }]}>{ticket.title}</Text>
                            <Text style={[styles.ticketMeta, { color: theme.textMuted }]}>
                                STATUS: {ticket.status} • {ticket.followers?.length || 0} FOLLOWERS
                            </Text>
                        </View>
                        <TouchableOpacity 
                            style={[styles.miniBtn, { backgroundColor: theme.warning + '20' }]}
                            onPress={(e) => {
                                e.stopPropagation();
                                handleNudge(ticket);
                            }}
                        >
                            <MaterialCommunityIcons name="bell-ring-outline" size={16} color={theme.warning} />
                        </TouchableOpacity>
                        {(Date.now() - (ticket.createdAt || 0) < 3600000) && (
                            <TouchableOpacity 
                                style={[styles.miniBtn, { backgroundColor: theme.error + '20', padding: 8, borderRadius: 8, marginLeft: 8 }]}
                                onPress={(e) => {
                                    e.stopPropagation();
                                    handleDeleteTicket(ticket.id, false);
                                }}
                            >
                                <MaterialCommunityIcons name="close-circle-outline" size={16} color={theme.error} />
                            </TouchableOpacity>
                        )}
                    </TouchableOpacity>
                ))}
            </View>
        )}

        {/* Executive Library */}
        <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Executive Library</Text>
            <TouchableOpacity 
                style={[styles.actionBtn, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, marginTop: 10 }]} 
                onPress={() => setRepoModalVisible(true)}
            >
                <Text style={{ color: theme.text, fontWeight: '900', fontSize: 13, letterSpacing: 1 }}>VIEW PROJECT REPOSITORY</Text>
            </TouchableOpacity>
        </View>

        <TouchableOpacity 
            style={[styles.actionBtn, { backgroundColor: theme.primary + '15', borderWidth: 1, borderColor: theme.primary, marginTop: 15, marginBottom: 40 }]} 
            onPress={() => router.push('/governance/constitution')}
        >
            <MaterialCommunityIcons name="scale-balance" size={20} color={theme.primary} />
            <Text style={{ color: theme.primary, fontWeight: '900', fontSize: 13, letterSpacing: 1, marginLeft: 8 }}>REPUBLIC CONSTITUTION</Text>
        </TouchableOpacity>

        {/* Project Repository Modal */}
        {repoModalVisible && (
            <View style={styles.modalOverlay}>
                <View style={[styles.timelineModal, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.modalHeader}>
                        <Text style={[styles.modalTitle, { color: theme.text }]}>Project Repository</Text>
                        <TouchableOpacity onPress={() => setRepoModalVisible(false)}>
                            <MaterialCommunityIcons name="close" size={24} color={theme.textMuted} />
                        </TouchableOpacity>
                    </View>
                    <Text style={{ color: theme.primary, fontWeight: 'bold', marginBottom: 20 }}>Historical Executive Data</Text>
                    
                    <ScrollView style={{ maxHeight: 300 }}>
                    <View style={{ gap: 15 }}>
                        <TouchableOpacity 
                            style={[styles.repoItem, { borderBottomColor: theme.border }]}
                            onPress={() => Alert.alert('Project "Green Grid"', 'Accessing historical sustainability metrics for the 2024 Energy Push...')}
                        >
                            <Text style={[styles.repoTitle, { color: theme.text }]}>Project &quot;Green Grid&quot; 2024</Text>
                            <Text style={[styles.repoMeta, { color: theme.textMuted }]}>Completed • Success Rate: 98%</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                            style={[styles.repoItem, { borderBottomColor: theme.border }]}
                            onPress={() => Alert.alert('Recycling Initiative', 'Opening budget audit reports for the Waste Recycling project...')}
                        >
                            <Text style={[styles.repoTitle, { color: theme.text }]}>Waste Recycling Initiative</Text>
                            <Text style={[styles.repoMeta, { color: theme.textMuted }]}>Archived • Budget Variance: +12%</Text>
                        </TouchableOpacity>
                    </View>
                    </ScrollView>
                </View>
            </View>
        )}

        {/* Assignment Modal */}
        {showAssignModal && (
            <View style={styles.modalOverlay}>
                <View style={[styles.timelineModal, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.modalHeader}>
                        <Text style={[styles.modalTitle, { color: theme.text }]}>Assign Lead Executor</Text>
                        <TouchableOpacity onPress={() => setShowAssignModal(null)}>
                            <MaterialCommunityIcons name="close" size={24} color={theme.textMuted} />
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={{ maxHeight: 300 }}>
                        {subLeaders.map(leader => (
                            <TouchableOpacity 
                                key={leader.id} 
                                onPress={() => {
                                    updateTicketStatus(showAssignModal, 'ASSIGNED', leader.id, leader.name || leader.username, authUser?.id);
                                    setShowAssignModal(null);
                                }}
                                style={[styles.leaderAssignRow, { borderBottomColor: theme.border }]}
                            >
                                <Text style={{ color: theme.text, fontWeight: 'bold' }}>{leader.name || leader.username}</Text>
                                <Text style={{ color: theme.textMuted, fontSize: 10 }}>RANK {leader.rank}</Text>
                            </TouchableOpacity>
                        ))}
                        {subLeaders.length === 0 && <Text style={{ color: theme.textMuted }}>No sub-leaders available.</Text>}
                    </ScrollView>
                </View>
            </View>
        )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
    container: { flex: 1, marginTop: 15 },
    section: { marginBottom: 30, paddingHorizontal: 20 },
    sectionTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5, marginBottom: 15 },
    
    actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 18, borderRadius: 20 },
    actionBtnText: { fontWeight: '900', letterSpacing: 1 },

    // Tickets
    ticketCard: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 16, borderWidth: 1, marginBottom: 10 },
    ticketTitle: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
    ticketMeta: { fontSize: 10, fontWeight: '600' },
    ticketActions: { flexDirection: 'row', gap: 8 },

    // Action Center
    actionCenter: { padding: 20, borderRadius: 24, borderWidth: 1, marginBottom: 25 },
    actionCenterTitle: { fontSize: 13, fontWeight: '900', letterSpacing: 1, marginBottom: 15, textTransform: 'uppercase' },

    leaderAssignRow: { paddingVertical: 12, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    miniBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

    // Modals
    modalOverlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', zIndex: 200 },
    timelineModal: { width: '90%', padding: 25, borderRadius: 24, borderWidth: 1 },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
    modalTitle: { fontSize: 18, fontWeight: '800' },
    repoItem: { paddingVertical: 12, borderBottomWidth: 1 },
    repoTitle: { fontSize: 14, fontWeight: '800', marginBottom: 4 },
    repoMeta: { fontSize: 11, fontWeight: '600' },
});
