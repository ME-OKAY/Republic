import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { db } from '@/lib/firebase';
import { useRouter } from 'expo-router';
import { collection, onSnapshot, query, where, doc, updateDoc, addDoc } from 'firebase/firestore';
import { useLocation } from '@/contexts/LocationContext';
import { useAuth } from '@/contexts/AuthContext';
import { toggleFollowTicket, applyForRoleInTicket, updateTicketStatus, getSubLeaders, deleteTicket } from '@/lib/governanceUtils';

export default function JudiciaryTab({ isVisible }: { isVisible: boolean }) {
  const { theme } = useTheme();
  const { user: authUser } = useAuth();
  const router = useRouter();

  const [followedCases, setFollowedCases] = useState<any[]>([]);
  const [publicCases, setPublicCases] = useState<any[]>([]);
  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [subLeaders, setSubLeaders] = useState<any[]>([]);
  const [showAssignModal, setShowAssignModal] = useState<string | null>(null);

  const { scoutPath, scoutLevel } = useLocation();
  const currentScopeId = scoutPath[scoutPath.length - 1]?.id || 'global';
  const currentScopeLabel = scoutPath[scoutPath.length - 1]?.label || 'Republic';

  useEffect(() => {
    if (!isVisible) return;
    
    const unsubTickets = onSnapshot(query(
        collection(db, 'governance_tickets'), 
        where('branch', '==', 'JUDICIARY')
    ), (snap) => {
        const all = snap.docs.map(d => ({ ...d.data(), id: d.id }));
        const currentId = authUser?.id;
        
        setFollowedCases(all.filter((t: any) => t.followers?.includes(currentId)));
        setPublicCases(all.filter((t: any) => !t.followers?.includes(currentId)));
        setMyTickets(all.filter((t: any) => t.citizenId === currentId));
    }, (err) => {
        console.error("Judiciary Tickets Error:", err);
    });

    if (authUser && authUser.rank! <= 4) {
        getSubLeaders(authUser.rank).then(setSubLeaders);
    }

    return () => unsubTickets();
  }, [isVisible, currentScopeId, authUser?.id, authUser?.rank]);

  const handleToggleFollow = async (ticketId: string) => {
      if (!authUser) return;
      await toggleFollowTicket(ticketId, authUser.id);
      import('expo-haptics').then(Haptics => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
  };

  const handleApplyRole = (ticketId: string) => {
      Alert.prompt(
          'Apply for Role',
          'What role would you like to apply for in this case (Witness, Legal Aide, Jury)?',
          [
              { text: 'Cancel', style: 'cancel' },
              { 
                text: 'Apply', 
                onPress: async (roleName) => {
                    if (roleName && authUser) {
                        await applyForRoleInTicket(ticketId, authUser.id, authUser.username || 'Citizen', roleName);
                        Alert.alert('Success', 'Application filed.');
                    }
                }
              }
          ]
      );
  };

  const handlePublicSubmission = () => {
      router.push('/governance/case/new');
  };

  const handleDeleteTicket = async (ticketId: string, isTermination: boolean) => {
    Alert.alert(
        isTermination ? 'Terminate Ticket' : 'Withdraw Case',
        isTermination 
            ? 'As a high-ranking leader, you are removing this from public record. This action is permanent. Proceed?'
            : 'You are withdrawing this case. This action is permanent and can only be done within 1 hour of filing. Proceed?',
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

  const isTopLeader = authUser && authUser.rank! <= 4;

  const renderCaseCard = (ticket: any, isFollowed: boolean) => (
    <TouchableOpacity 
        key={ticket.id} 
        style={[styles.ticketCard, { backgroundColor: theme.card, borderColor: theme.border }]}
        onPress={() => router.push(`/governance/case/${ticket.id}`)}
    >
        <View style={{ flex: 1 }}>
            <Text style={[styles.ticketTitle, { color: theme.text }]}>{ticket.title}</Text>
            <Text style={[styles.ticketMeta, { color: theme.textMuted }]}>
                {ticket.followers?.length || 0} TRACKING • STATUS: {ticket.status}
            </Text>
            {ticket.assignedToName && (
                <View style={styles.panelInfo}>
                    <Text style={[styles.panelTitle, { color: theme.secondary }]}>JUDICIARY PANEL</Text>
                    <Text style={[styles.ticketMeta, { color: theme.text }]}>{ticket.assignedToName}</Text>
                </View>
            )}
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
            <Text style={[styles.actionCenterTitle, { color: theme.text }]}>Judicial Actions</Text>
            <TouchableOpacity 
                onPress={handlePublicSubmission} 
                style={[styles.actionBtn, { backgroundColor: theme.primary }]}
            >
                <MaterialCommunityIcons name="scale-balance" size={20} color={theme.primaryText} />
                <Text style={[styles.actionBtnText, { color: theme.primaryText }]}>FILE PUBLIC SUIT</Text>
            </TouchableOpacity>
        </View>

        {/* 1. Followed Cases */}
        {followedCases.length > 0 && (
            <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Following</Text>
                {followedCases.map(ticket => renderCaseCard(ticket, true))}
            </View>
        )}

        {/* 2. Public Cases */}
        <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Filed Cases</Text>
            {publicCases.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 14 }}>No public suits in this district.</Text>
            ) : (
                publicCases.map(ticket => renderCaseCard(ticket, false))
            )}
        </View>

        {/* 3. My Suits */}
        {myTickets.length > 0 && (
            <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>My Suits</Text>
                {myTickets.map(ticket => (
                    <TouchableOpacity 
                        key={ticket.id} 
                        style={[styles.ticketCard, { backgroundColor: theme.card, borderColor: theme.border }]}
                        onPress={() => router.push(`/governance/case/${ticket.id}`)}
                    >
                        <View style={{ flex: 1 }}>
                            <Text style={[styles.ticketTitle, { color: theme.text }]}>{ticket.title}</Text>
                            <Text style={[styles.ticketMeta, { color: theme.textMuted }]}>STATUS: {ticket.status}</Text>
                        </View>
                        <TouchableOpacity 
                            style={[styles.miniBtn, { backgroundColor: theme.warning + '20', padding: 8, borderRadius: 8 }]}
                            onPress={(e) => {
                                e.stopPropagation();
                                updateDoc(doc(db, 'governance_tickets', ticket.id), { followUpCount: (ticket.followUpCount || 0) + 1 });
                                Alert.alert('Protocol Nudge', 'You have alerted current leadership to this suit.');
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

        {/* Constitution Footer */}
        <TouchableOpacity 
            style={[styles.actionBtn, { backgroundColor: theme.primary + '15', borderWidth: 1, borderColor: theme.primary, marginTop: 40 }]} 
            onPress={() => router.push('/governance/constitution')}
        >
            <MaterialCommunityIcons name="book-open-variant" size={20} color={theme.primary} />
            <Text style={{ color: theme.primary, fontWeight: '900', fontSize: 13, letterSpacing: 1, marginLeft: 8 }}>REPUBLIC CONSTITUTION</Text>
        </TouchableOpacity>

        {/* Assignment Modal */}
        {showAssignModal && (
            <View style={styles.modalOverlay}>
                <View style={[styles.timelineModal, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <View style={styles.modalHeader}>
                        <Text style={[styles.modalTitle, { color: theme.text }]}>Assign Presiding Elder</Text>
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

    panelInfo: { marginTop: 10, padding: 10, backgroundColor: 'rgba(0,0,0,0.02)', borderRadius: 12 },
    panelTitle: { fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 4 },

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
});
