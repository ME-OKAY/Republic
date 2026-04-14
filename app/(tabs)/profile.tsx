import { View, Text, StyleSheet, TouchableOpacity, Image, ScrollView, Animated as RNAnimated, Alert, TextInput, Modal, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState, useEffect, useRef } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, onSnapshot, updateDoc, collection, query, where, getDoc, getDocs, writeBatch, collectionGroup } from 'firebase/firestore';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { getRankInfo, RANK_CAPACITY, RANK_TITLES, CUSTOM_CAPACITY, parseLocationId, formatLocation } from '@/lib/utils';

export default function ProfileScreen() {
  const { theme, isDark, toggleTheme } = useTheme();
  const { signOut, user: authUser } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [user, setUser] = useState<any>(null); // This will now hold the Firestore user profile
  const [stats, setStats] = useState({ structures: 0, keeps: 0 });
  const [ownedStructures, setOwnedStructures] = useState<any[]>([]);
  const [homeLocationStr, setHomeLocationStr] = useState<string | null>(null);
  const scrollY = useRef(new RNAnimated.Value(0)).current;

  // Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  
  // Appointment Flow State
  const [showAppointModal, setShowAppointModal] = useState(false);
  const [appointStep, setAppointStep] = useState(1);
  const [targetHandle, setTargetHandle] = useState('');
  const [targetUser, setTargetUser] = useState<any>(null);
  const [selectedRank, setSelectedRank] = useState<number | null>(null);
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [rankCounts, setRankCounts] = useState<Record<number, number>>({});
  const [customRankCounts, setCustomRankCounts] = useState<Record<number, number>>({});
  const [isCustomTitle, setIsCustomTitle] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isAppointing, setIsAppointing] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [isRank1Vacant, setIsRank1Vacant] = useState(false);
  const holdInterval = useRef<any>(null);

  useEffect(() => {
    if (!authUser) return;

    // Listen to user profile
    const unsubUser = onSnapshot(doc(db, 'users', authUser.id), (snap) => {
      if (snap.exists()) {
        const u = snap.data();
        setUser(u);
        
        if (!isEditing && u) {
          setEditName(u.name || '');
          setEditBio(u.bio || '');
        }

        if (u.homeDistrictId || u.homeCountyId || u.homeVillageId) {
             const dStr = u.homeDistrictName || u.homeDistrictId;
             const cStr = u.homeCountyName || u.homeCountyId;
             const vStr = u.homeVillageName || u.homeVillageId;
             setHomeLocationStr(formatLocation(dStr, cStr, vStr));
        } else {
             setHomeLocationStr(null);
        }
      }
    });

    // Listen to structures for stats and list
    const unsubStructs = onSnapshot(query(collection(db, 'structures'), where('ownerId', '==', authUser.id)), (snap) => {
        const docs = snap.docs.map(d => ({ ...d.data(), id: d.id }));
        setStats(prev => ({ ...prev, structures: docs.length }));
        
        const enhancedStructs = docs.map((s: any) => {
             const dStr = s.districtName || s.districtId;
             const cStr = s.countyName || s.countyId;
             const vStr = s.villageName || s.villageId;
             
             return { ...s, locationString: formatLocation(dStr, cStr, vStr) };
        });
        
        setOwnedStructures(enhancedStructs);
    });

    // Watch for Rank 1 vacancy
    const qRank1 = query(collection(db, 'users'), where('rank', '==', 1));
    const unsubRank1 = onSnapshot(qRank1, (snap) => {
        setIsRank1Vacant(snap.empty);
    });

    return () => {
        unsubUser();
        unsubStructs();
        unsubRank1();
    };
  }, [authUser?.id, isEditing]);

  const activeUser = user || authUser;

  if (!activeUser) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={{ color: theme.textMuted, marginTop: 15 }}>Synchronizing Profile...</Text>
      </View>
    );
  }

  const headerHeight = RNAnimated.diffClamp(scrollY, 0, 100).interpolate({
    inputRange: [0, 100],
    outputRange: [1, 0.8],
    extrapolate: 'clamp',
  });

  const syncUserDataAcrossCollections = async (newAvatar?: string, newName?: string) => {
    if (!authUser) return 0;
    try {
        const updates: any = {};
        if (newAvatar) updates.avatar = newAvatar;
        if (newName) updates.username = newName;
        
        if (Object.keys(updates).length === 0) return 0;

        console.log(`[Sync] Starting global synchronization for user ${authUser.id}...`);

        // 1. Fetch all documents authored by this user
        const postSnaps = await getDocs(query(collection(db, 'posts'), where('userId', '==', authUser.id))).catch(() => ({ docs: [] }));
        const commentSnaps = await getDocs(query(collection(db, 'comments'), where('userId', '==', authUser.id))).catch(() => ({ docs: [] }));

        // 2. Update Keeps (Collection Group)
        let keepDocs: any[] = [];
        try {
            const keepsQuery = query(collectionGroup(db, 'keeps'), where('userId', '==', authUser.id));
            const keepSnaps = await getDocs(keepsQuery);
            keepDocs = keepSnaps.docs;
        } catch (e) {
            console.warn("[Sync] Keeps synchronization skipped: Missing COLLECTION_GROUP index or permissions.");
        }

        // Combine and filter for unique references
        const rawDocs = [...(postSnaps as any).docs, ...(commentSnaps as any).docs, ...keepDocs];
        const uniqueDocs = rawDocs.filter((doc, index, self) => 
            index === self.findIndex((t) => t.ref.path === doc.ref.path)
        );
        
        if (uniqueDocs.length === 0) {
            console.log("[Sync] No documents found to synchronize.");
            return 0;
        }

        console.log(`[Sync] Updating ${uniqueDocs.length} documents in batches...`);

        // Perform updates in batches
        let updatedCount = 0;
        for (let i = 0; i < uniqueDocs.length; i += 450) {
            const batch = writeBatch(db);
            const chunk = uniqueDocs.slice(i, i + 450);
            chunk.forEach(d => {
                batch.update(d.ref, updates);
                updatedCount++;
            });
            await batch.commit();
            console.log(`[Sync] Batch committed: ${updatedCount}/${uniqueDocs.length}`);
        }
        
        return updatedCount;
    } catch (e) {
        console.error("[Sync] Global Synchronization failed", e);
        return 0;
    }
  };

  const handleSaveProfile = async () => {
    if (!authUser) return;
    setIsEditing(false);
    await updateDoc(doc(db, 'users', authUser.id), {
      name: editName,
      bio: editBio
    });
    
    // Sync name change to all posts/comments
    if (editName !== user?.name) {
        const count = await syncUserDataAcrossCollections(undefined, editName);
        if (count > 0) {
            Alert.alert('Identity Synchronized', `Your name was updated across ${count} past transmissions.`);
        }
    }
  };

  const handleChangeAvatar = async () => {
    try {
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.8,
        });

        if (!result.canceled && result.assets[0].uri && authUser) {
            setIsUploading(true);
            const cloudinaryUrl = await uploadToCloudinary(result.assets[0].uri, 'image');
            
            await updateDoc(doc(db, 'users', authUser.id), {
                avatar: cloudinaryUrl,
                // Assign handle if missing and user has structures
                ...(!user.handle && stats.structures > 0 ? { 
                    handle: `@${user.name.replace(/\s+/g, '').toLowerCase()}${Math.floor(1000 + Math.random() * 9000)}` 
                } : {})
            });

            // Sync avatar change to all posts/comments
            const count = await syncUserDataAcrossCollections(cloudinaryUrl, undefined);
            
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Success', `Profile picture updated and synchronized across ${count} past transmissions.`);
        }
    } catch (error) {
        console.error('Avatar change error:', error);
        Alert.alert('Error', 'Failed to update profile picture. Check your connection.');
    } finally {
        setIsUploading(false);
    }
  };

  const handleSearchUser = async () => {
    if (!targetHandle.startsWith('@')) {
        Alert.alert('Invalid Handle', 'Republic handles must start with @');
        return;
    }
    setIsSearching(true);
    try {
        const q = query(collection(db, 'users'), where('handle', '==', targetHandle.toLowerCase()));
        const snap = await getDocs(q);
        if (snap.empty) {
            Alert.alert('Not Found', 'No citizen found with this identity handle.');
        } else {
            const uData = snap.docs[0].data();
            setTargetUser({ ...uData, id: snap.docs[0].id });
            setAppointStep(2);
            fetchRankCounts();
        }
    } catch (e) {
        Alert.alert('Search Error', 'System could not verify the handle.');
    } finally {
        setIsSearching(false);
    }
  };

  const fetchRankCounts = async () => {
    const counts: Record<number, number> = {};
    const customCounts: Record<number, number> = {};
    for (let r = 2; r <= 7; r++) {
        const q = query(collection(db, 'users'), where('rank', '==', r));
        const snap = await getDocs(q);
        counts[r] = snap.size;
        
        let customCount = 0;
        snap.docs.forEach(doc => {
            const data = doc.data();
            const firstTitle = data.titles && data.titles[0];
            if (firstTitle && !RANK_TITLES[r].includes(firstTitle)) {
                customCount++;
            }
        });
        customCounts[r] = customCount;
    }
    setRankCounts(counts);
    setCustomRankCounts(customCounts);
  };

  const finalizeAppointment = async () => {
    const titleToUse = isCustomTitle ? customTitle.trim().toUpperCase() : selectedTitle;
    if (!targetUser || !selectedRank || !titleToUse) return;
    
    setIsAppointing(true);
    try {
        const userRef = doc(db, 'users', targetUser.id);
        const currentTitles = targetUser.titles || [];
        await updateDoc(userRef, {
            rank: selectedRank,
            titles: [titleToUse, ...currentTitles]
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Authorization Complete', `${targetUser.name} has been appointed as ${titleToUse}.`);
        setShowAppointModal(false);
        resetAppointFlow();
    } catch (e) {
        Alert.alert('Authorization Failed', 'High-level access update failed.');
    } finally {
        setIsAppointing(false);
    }
  };

  const handleResignation = async () => {
    if (!user || user.rank >= 8) return;
    Alert.alert(
      'Resign from Office',
      'Are you sure you want to voluntarily relinquish your current rank and official titles? This action will take immediate effect.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'CONFIRM RESIGNATION', 
          style: 'destructive',
          onPress: async () => {
            try {
              await updateDoc(doc(db, 'users', authUser!.id), {
                rank: 8,
                titles: []
              });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              Alert.alert('Protocol Complete', 'You have returned to the general population as a Citizen.');
            } catch (e) {
              Alert.alert('Error', 'Resignation protocol failed.');
            }
          }
        }
      ]
    );
  };

  const handleTermination = async () => {
    if (!targetUser || !user || user.rank >= targetUser.rank) {
        Alert.alert('Access Denied', 'You do not hold sufficient rank to terminate this citizen.');
        return;
    }
    
    Alert.alert(
      'TERMINATE AUTHORITY',
      `Are you certain you wish to strip ${targetUser.name.toUpperCase()} of their current rank and titles? This is a high-level executive override.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'EXECUTE TERMINATION', 
          style: 'destructive',
          onPress: async () => {
            try {
              setIsAppointing(true);
              await updateDoc(doc(db, 'users', targetUser.id), {
                rank: 8,
                titles: []
              });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              Alert.alert('Authority Terminated', `Citizen ${targetUser.name} has been stripped of all official leadership titles.`);
              setShowAppointModal(false);
              resetAppointFlow();
            } catch (e) {
              Alert.alert('Error', 'Termination protocol failed.');
            } finally {
              setIsAppointing(false);
            }
          }
        }
      ]
    );
  };

  const handleToggleRankVisibility = async () => {
    if (!user) return;
    try {
        const newHiddenStatus = !user.hideRank;
        await updateDoc(doc(db, 'users', authUser!.id), {
            hideRank: newHiddenStatus
        });
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {
        Alert.alert('Error', 'Failed to update privacy settings.');
    }
  };

  const resetAppointFlow = () => {
    setAppointStep(1);
    setTargetHandle('');
    setTargetUser(null);
    setSelectedRank(null);
    setSelectedTitle(null);
    setIsCustomTitle(false);
    setCustomTitle('');
    setHoldProgress(0);
  };

  const handleClaimGenesis = async () => {
    if (!user || user.rank < 8 || !authUser) return;
    try {
        await updateDoc(doc(db, 'users', authUser.id), {
            rank: 1,
            titles: ['FOUNDER & PRESIDENT', ...(user.titles || [])]
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Protocol Initiated', 'You are now the Absolute Authority of the Republic.');
    } catch (e) {
        Alert.alert('Connection Error', 'Genesis Protocol failed. Check your connection.');
    }
  };

  const handleHoldStart = () => {
    holdInterval.current = setInterval(() => {
        setHoldProgress(prev => {
            if (prev >= 1) {
                clearInterval(holdInterval.current);
                finalizeAppointment();
                return 1;
            }
            return prev + 0.1;
        });
    }, 100);
  };

  const handleHoldEnd = () => {
    if (holdProgress < 1) {
        setHoldProgress(0);
        clearInterval(holdInterval.current);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
      >
        <RNAnimated.ScrollView 
          onScroll={RNAnimated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: 100 + insets.bottom }]}
        >
        <RNAnimated.View style={[styles.header, { transform: [{ scale: headerHeight }] }]}>
          <TouchableOpacity 
            style={styles.avatarContainer} 
            onPress={handleChangeAvatar}
            disabled={isUploading}
          >
            <Image source={{ uri: activeUser.avatar }} style={[styles.avatar, { borderColor: theme.border }]} />
            {isUploading && (
                <View style={[styles.uploadOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
                    <MaterialCommunityIcons name="cloud-upload" size={32} color="#fff" />
                </View>
            )}
            <View style={[styles.badgeContainer, { backgroundColor: theme.primary, borderColor: theme.background }]}>
                <MaterialCommunityIcons name={isUploading ? "loading" : "camera"} size={16} color={theme.primaryText} />
            </View>
          </TouchableOpacity>
          
           <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
               <View style={[styles.brandChip, { backgroundColor: getRankInfo(activeUser.rank).color + '20', borderColor: getRankInfo(activeUser.rank).color, borderWidth: 1 }]}>
                   <MaterialCommunityIcons name={getRankInfo(activeUser.rank).icon as any} size={12} color={getRankInfo(activeUser.rank).color} />
                   <Text style={{ color: getRankInfo(activeUser.rank).color, fontSize: 10, fontWeight: '900', marginLeft: 5 }}>{getRankInfo(activeUser.rank).label.toUpperCase()}</Text>
               </View>
               
               {activeUser.rank < 8 && (
                   <TouchableOpacity onPress={handleToggleRankVisibility} style={{ padding: 4 }}>
                       <MaterialCommunityIcons 
                           name={activeUser.hideRank ? "eye-off-outline" : "eye-outline"} 
                           size={16} 
                           color={activeUser.hideRank ? theme.error : theme.textMuted} 
                       />
                   </TouchableOpacity>
               )}
           </View>
          
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 5 }}>
              {isEditing ? (
                  <TextInput 
                      style={[styles.name, { color: theme.text, minWidth: 150, textAlign: 'center', borderBottomWidth: 1, borderColor: theme.border }]} 
                      value={editName}
                      onChangeText={setEditName}
                      autoFocus
                  />
              ) : (
                  <Text style={[styles.name, { color: theme.text }]}>{activeUser.name}</Text>
              )}
              <TouchableOpacity onPress={isEditing ? handleSaveProfile : () => setIsEditing(true)} style={{ marginLeft: 10, padding: 5 }}>
                  <MaterialCommunityIcons name={isEditing ? "content-save-outline" : "pencil-outline"} size={20} color={theme.primary} />
              </TouchableOpacity>
        </View>
          
          {isEditing ? (
              <TextInput 
                  style={[styles.bio, { color: theme.text, textAlign: 'center', borderBottomWidth: 1, borderColor: theme.border, minWidth: '80%' }]} 
                  value={editBio}
                  onChangeText={setEditBio}
                  multiline
              />
          ) : (
              <Text style={[styles.bio, { color: theme.textMuted }]}>{activeUser.bio}</Text>
          )}

          {homeLocationStr && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, backgroundColor: theme.card, paddingHorizontal: 15, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: theme.border }}>
                  <MaterialCommunityIcons name="map-marker-outline" size={14} color={theme.accent} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text, marginLeft: 6 }}>{homeLocationStr}</Text>
              </View>
          )}

          {user && user.rank < 8 && !isEditing && (
              <TouchableOpacity 
                onPress={handleResignation}
                style={{ marginTop: 15, paddingVertical: 5, paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: theme.error + '40' }}
              >
                  <Text style={{ color: theme.error, fontSize: 10, fontWeight: '900', letterSpacing: 1 }}>RESIGN FROM OFFICE</Text>
              </TouchableOpacity>
          )}

          <View style={styles.resourceBar}>
             <View style={[styles.resourceItem, { backgroundColor: theme.card }]}>
                <MaterialCommunityIcons name="account-multiple-plus-outline" size={20} color={theme.primary} />
                <View>
                    <Text style={[styles.resVal, { color: theme.text }]}>
                        {ownedStructures.reduce((sum, s) => sum + (s.uniqueVisitors?.length || 0), 0)}
                    </Text>
                    <Text style={[styles.resLabel, { color: theme.text }]}>NEW VISITS</Text>
                </View>
             </View>
             <View style={[styles.resourceItem, { backgroundColor: theme.card }]}>
                <MaterialCommunityIcons name="chart-line" size={20} color={theme.accent} />
                <View>
                    <Text style={[styles.resVal, { color: theme.text }]}>
                        {ownedStructures.reduce((sum, s) => sum + (s.totalVisits || 0), 0)}
                    </Text>
                    <Text style={[styles.resLabel, { color: theme.text }]}>TOTAL VISITATIONS</Text>
                </View>
             </View>
          </View>
        </RNAnimated.View>

        <View style={styles.statsGrid}>
          <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.statValue, { color: theme.text }]}>{stats.structures}</Text>
            <Text style={[styles.statLabel, { color: theme.text }]}>Buildings Built</Text>
          </View>
          <View style={[styles.statBox, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.statValue, { color: theme.text }]}>{activeUser.keeps?.length || 0}</Text>
            <Text style={[styles.statLabel, { color: theme.text }]}>Items Saved</Text>
          </View>
        </View>

        {isRank1Vacant && (stats.structures > 0 || ownedStructures.length > 0) && (activeUser.rank === 8 || !activeUser.rank) && (
            <View style={styles.appointSection}>
                <TouchableOpacity 
                    style={[styles.appointCard, { backgroundColor: '#FFBF0020', borderColor: '#FFBF00', borderStyle: 'solid' }]}
                    onPress={() => {
                        Alert.alert('Genesis Protocol', 'Are you ready to initiate the founding documents of the Republic and claim Rank 1 authority?', [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'INITIATE PROTOCOL', style: 'default', onPress: handleClaimGenesis }
                        ]);
                    }}
                >
                    <View style={styles.appointHeader}>
                        <MaterialCommunityIcons name="crown" size={24} color="#FFBF00" />
                        <Text style={[styles.appointTitle, { color: '#FFBF00' }]}>GENESIS PROTOCOL</Text>
                    </View>
                    <Text style={[styles.appointSubtitle, { color: theme.text }]}>
                        The Republic has no Absolute Authority. As a builder, you are eligible to claim the Founding Rank.
                    </Text>
                    <View style={[styles.authBadge, { backgroundColor: '#FFBF00' }]}>
                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#000' }}>FOUNDATION ELIGIBLE</Text>
                    </View>
                </TouchableOpacity>
            </View>
        )}

        {activeUser.rank < 8 && (
            <View style={styles.appointSection}>
                <TouchableOpacity 
                    style={[styles.appointCard, { backgroundColor: getRankInfo(activeUser.rank).color + '10', borderColor: getRankInfo(activeUser.rank).color }]}
                    onPress={() => setShowAppointModal(true)}
                >
                    <View style={styles.appointHeader}>
                        <MaterialCommunityIcons name="shield-account-variant" size={24} color={getRankInfo(activeUser.rank).color} />
                        <Text style={[styles.appointTitle, { color: getRankInfo(activeUser.rank).color }]}>APPOINT SECTION</Text>
                    </View>
                    <Text style={[styles.appointSubtitle, { color: theme.textMuted }]}>
                        You have authority to assign leadership positions to citizens within your sector.
                    </Text>
                    <View style={[styles.authBadge, { backgroundColor: getRankInfo(activeUser.rank).color }]}>
                        <Text style={{ fontSize: 10, fontWeight: '900', color: '#000' }}>AUTHORIZED ACCESS</Text>
                    </View>
                </TouchableOpacity>
            </View>
        )}

        <Text style={[styles.sectionTitle, { color: theme.text }]}>My Status</Text>
        <View style={{ paddingHorizontal: 20 }}>
            <View style={[styles.statusCard, { backgroundColor: theme.card, borderColor: getRankInfo(activeUser.rank).color, borderWidth: 1.5 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={[styles.rankIconCircle, { backgroundColor: getRankInfo(activeUser.rank).color + '20' }]}>
                        <MaterialCommunityIcons name={getRankInfo(activeUser.rank).icon as any} size={32} color={getRankInfo(activeUser.rank).color} />
                    </View>
                    <View style={{ marginLeft: 16, flex: 1 }}>
                        <Text style={[styles.statusRank, { color: getRankInfo(activeUser.rank).color }]}>{getRankInfo(activeUser.rank).label.toUpperCase()}</Text>
                        <Text style={{ fontSize: 10, color: theme.textMuted, fontWeight: 'bold' }}>RANK AUTHORIZATION: {activeUser.rank || 8}</Text>
                    </View>
                </View>
                
                {activeUser.titles && activeUser.titles.length > 0 && (
                    <View style={[styles.divider, { backgroundColor: theme.border, height: 1, marginVertical: 12 }]} />
                )}
                
                {activeUser.titles && activeUser.titles.length > 0 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {activeUser.titles.map((title: string, idx: number) => (
                            <View key={idx} style={[styles.titleTag, { backgroundColor: theme.background, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: theme.border }]}>
                                <MaterialCommunityIcons name="shield-check-outline" size={10} color={theme.primary} />
                                <Text style={{ color: theme.text, fontSize: 9, fontWeight: 'bold' }}>{title.toUpperCase()}</Text>
                            </View>
                        ))}
                    </View>
                )}
            </View>
        </View>
 
        <Text style={[styles.sectionTitle, { color: theme.text, marginTop: 30 }]}>My Real Estate</Text>
        {ownedStructures.length === 0 ? (
            <Text style={{ color: theme.textMuted, marginHorizontal: 20 }}>You do not own any properties yet. Build a structure on the map to start your empire.</Text>
        ) : (
            <View style={{ paddingHorizontal: 20, gap: 12, paddingBottom: 40 }}>
                {ownedStructures.map(struct => (
                    <TouchableOpacity 
                        key={struct.id} 
                        style={[styles.propertyCard, { backgroundColor: theme.card, borderColor: theme.border, width: '100%', height: 'auto', flexDirection: 'row', padding: 16, alignItems: 'flex-start', justifyContent: 'flex-start' }]}
                        onPress={() => Alert.alert('Property Details', `${struct.name}\n${struct.locationString || `Location: q${struct.q}, r${struct.r}`}\nFloors: ${struct.floors}\nShape: ${struct.shape}\nNew Visits: ${struct.uniqueVisitors?.length || 0}\nTotal Visitations: ${struct.totalVisits || 0}`)}
                    >
                        <View style={{ width: 54, height: 54, borderRadius: 16, backgroundColor: theme.primary + '15', alignItems: 'center', justifyContent: 'center' }}>
                            <MaterialCommunityIcons name={struct.shape === 'Ziggurat' ? 'pyramid' : 'office-building'} size={32} color={theme.primary} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 16 }}>
                            <Text style={[styles.propertyName, { color: theme.text, fontSize: 16, marginBottom: 2 }]} numberOfLines={1}>{struct.name}</Text>
                            <Text style={[styles.propertyLoc, { color: theme.textMuted, fontSize: 10 }]} numberOfLines={1}>{struct.locationString || `Pos: Q${struct.q}, R${struct.r}`}</Text>
                            <View style={{ flexDirection: 'row', gap: 15, marginTop: 12 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <MaterialCommunityIcons name="account-multiple-plus-outline" size={14} color={theme.textMuted} />
                                    <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: 'bold' }}>{struct.uniqueVisitors?.length || 0} UNIQUES</Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <MaterialCommunityIcons name="chart-line" size={14} color={theme.textMuted} />
                                    <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: 'bold' }}>{struct.totalVisits || 0} TOTAL</Text>
                                </View>
                            </View>
                        </View>
                        <View style={[styles.propertyBadge, { backgroundColor: theme.primary + '20', position: 'absolute', top: 16, right: 16 }]}>
                            <Text style={{ color: theme.primary, fontSize: 10, fontWeight: 'bold' }}>{struct.floors} FLOORS</Text>
                        </View>
                    </TouchableOpacity>
                ))}
            </View>
        )}

        <View style={styles.settingsSection}>
            <TouchableOpacity style={[styles.actionRow, { borderTopWidth: 0, borderBottomWidth: 1, borderBottomColor: theme.border }]} onPress={toggleTheme}>
                 <MaterialCommunityIcons name="theme-light-dark" size={24} color={theme.text} />
                 <Text style={[styles.actionText, { color: theme.text }]}>Dark Mode ({isDark ? 'On' : 'Off'})</Text>
                 <View style={{ flex: 1 }} />
                 <IconSymbol name="chevron.right" size={20} color={theme.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.actionRow, { borderBottomWidth: 1, borderBottomColor: theme.border }]}
                onPress={async () => {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

                    // Derive identifier from username submitted at sign-up
                    const rawUsername = activeUser.username || activeUser.name || '';
                    const derivedHandle = `@${rawUsername.replace(/\s+/g, '').toLowerCase()}`;

                    // Auto-persist handle if not yet stored (idempotent — only runs once)
                    if (!activeUser.handle && authUser?.id && rawUsername) {
                        try {
                            await updateDoc(doc(db, 'users', authUser.id), { handle: derivedHandle });
                        } catch (_) {}
                    }

                    let statusTitle = 'GUEST (INACTIVE)';
                    let statusMsg   = 'Republic Identity not yet activated. Build or move into a structure to gain Resident status.';

                    if (activeUser.homeStructureId) {
                        statusTitle = 'CITIZEN (FULL ACCESS)';
                        statusMsg   = 'Full Citizenship Verified. You have a permanent home. All Governance rights are authorized.';
                    } else if (derivedHandle) {
                        statusTitle = 'RESIDENT (ACTIVE)';
                        statusMsg   = 'Identity Activated. You are a verified resident. Establish a primary home to unlock full Governance access.';
                    }

                    Alert.alert(
                        'Account Status',
                        `STATUS: ${statusTitle}\n` +
                        `IDENTIFIER: ${activeUser.handle || derivedHandle}\n\n` +
                        statusMsg
                    );
                }}
            >
                 <MaterialCommunityIcons name="shield-account-outline" size={24} color={theme.text} />
                 <Text style={[styles.actionText, { color: theme.text }]}>Account Status</Text>
                 <View style={{ flex: 1 }} />
                 <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '900', marginRight: 10 }}>
                    {!activeUser.handle ? 'GUEST' : (activeUser.homeStructureId ? 'CITIZEN' : 'RESIDENT')}
                 </Text>
                 <IconSymbol name="chevron.right" size={20} color={theme.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity 
                style={styles.actionRow}
                onPress={() => {
                    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
                        {text: 'Cancel', style: 'cancel'},
                        {text: 'Sign Out', style: 'destructive', onPress: async () => {
                            await signOut();
                        }}
                    ]);
                }}
            >
                 <MaterialCommunityIcons name="logout" size={24} color={theme.error} />
                 <Text style={[styles.actionText, { color: theme.error }]}>Sign Out</Text>
            </TouchableOpacity>
        </View>
        
        <View style={{ height: 100 }} />
      </RNAnimated.ScrollView>
    </KeyboardAvoidingView>

      {/* Appointment Modal */}
      <Modal visible={showAppointModal} animationType="slide" transparent>
          <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalOverlay}
          >
              <View style={[styles.modalContent, { 
                  backgroundColor: theme.card, 
                  borderColor: theme.border, 
                  borderWidth: 1,
                  marginBottom: Platform.OS === 'ios' ? insets.bottom + 20 : 20,
                  marginTop: insets.top + 20
              }]}>
                  <View style={styles.modalHeader}>
                      <Text style={[styles.modalTitle, { color: theme.text }]}>Command Center</Text>
                      <TouchableOpacity onPress={() => setShowAppointModal(false)}>
                          <MaterialCommunityIcons name="close" size={24} color={theme.textMuted} />
                      </TouchableOpacity>
                  </View>

                  {/* STEP 1: IDENTITY SEARCH */}
                  {appointStep === 1 && (
                      <View style={styles.flowStep}>
                          <Text style={[styles.stepLabel, { color: theme.textMuted }]}>ENTER CITIZEN HANDLE (e.g. @john)</Text>
                          <TextInput 
                              style={[styles.handleInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]} 
                              value={targetHandle}
                              onChangeText={setTargetHandle}
                              placeholder="@handle"
                              placeholderTextColor={theme.textMuted}
                              autoCapitalize="none"
                          />
                          <TouchableOpacity 
                            style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
                            onPress={handleSearchUser}
                            disabled={isSearching}
                          >
                             {isSearching ? <ActivityIndicator color="#000" /> : <Text style={styles.primaryBtnText}>VERIFY IDENTITY</Text>}
                          </TouchableOpacity>
                      </View>
                  )}

                  {/* STEP 2: LEVEL SELECTION */}
                  {appointStep === 2 && targetUser && (
                      <View style={styles.flowStep}>
                          <Text style={[styles.stepLabel, { color: theme.textMuted }]}>SELECT RANK LEVEL FOR {targetUser.name.toUpperCase()}</Text>
                          <ScrollView style={{ maxHeight: 300 }}>
                              {Object.keys(RANK_TITLES).map(r => parseInt(r)).filter(r => r > activeUser.rank && r < 8).map(r => (
                                  <TouchableOpacity 
                                    key={r}
                                    style={[styles.rankItem, { backgroundColor: theme.background, borderColor: selectedRank === r ? getRankInfo(r).color : theme.border }]}
                                    onPress={() => setSelectedRank(r)}
                                  >
                                      <View style={[styles.rankDot, { backgroundColor: getRankInfo(r).color }]} />
                                      <View style={{ flex: 1 }}>
                                          <Text style={[styles.rankLabel, { color: theme.text }]}>{getRankInfo(r).label.toUpperCase()}</Text>
                                          <View style={{ flexDirection: 'row', gap: 10 }}>
                                              <Text style={{ color: theme.textMuted, fontSize: 10 }}>Capacity: {rankCounts[r] || 0} / {RANK_CAPACITY[r]}</Text>
                                              {CUSTOM_CAPACITY[r] !== undefined && (
                                                  <Text style={{ color: theme.textMuted, fontSize: 10 }}>Custom: {customRankCounts[r] || 0} / {CUSTOM_CAPACITY[r]}</Text>
                                              )}
                                          </View>
                                      </View>
                                      <MaterialCommunityIcons name="chevron-right" size={20} color={theme.textMuted} />
                                  </TouchableOpacity>
                              ))}
                          </ScrollView>
                           {selectedRank && (
                               <TouchableOpacity 
                                 style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 15, opacity: rankCounts[selectedRank] >= RANK_CAPACITY[selectedRank] ? 0.5 : 1 }]}
                                 onPress={() => setAppointStep(3)}
                                 disabled={rankCounts[selectedRank] >= RANK_CAPACITY[selectedRank]}
                               >
                                  <Text style={styles.primaryBtnText}>{rankCounts[selectedRank] >= RANK_CAPACITY[selectedRank] ? 'RANK FULL' : 'PROCEED TO ROLES'}</Text>
                               </TouchableOpacity>
                           )}

                           {targetUser && targetUser.rank < 8 && user && user.rank < targetUser.rank && (
                               <TouchableOpacity 
                                 style={[styles.primaryBtn, { backgroundColor: 'transparent', marginTop: 10, borderWidth: 1, borderColor: theme.error }]}
                                 onPress={handleTermination}
                               >
                                  <Text style={[styles.primaryBtnText, { color: theme.error }]}>TERMINATE CURRENT AUTHORITY</Text>
                               </TouchableOpacity>
                           )}
                      </View>
                  )}

                  {/* STEP 3: TITLE SELECTION */}
                  {appointStep === 3 && selectedRank && (
                      <View style={styles.flowStep}>
                          <Text style={[styles.stepLabel, { color: theme.textMuted }]}>SELECT SPECIFIC ROLE (LEVEL {selectedRank})</Text>
                          <ScrollView style={{ maxHeight: 300 }}>
                               {RANK_TITLES[selectedRank].map(title => (
                                   <TouchableOpacity 
                                     key={title}
                                     style={[styles.rankItem, { backgroundColor: theme.background, borderColor: (selectedTitle === title && !isCustomTitle) ? theme.primary : theme.border }]}
                                     onPress={() => {
                                         setSelectedTitle(title);
                                         setIsCustomTitle(false);
                                     }}
                                   >
                                       <Text style={[styles.rankLabel, { color: theme.text }]}>{title.toUpperCase()}</Text>
                                       {(selectedTitle === title && !isCustomTitle) && <MaterialCommunityIcons name="check-decagram" size={20} color={theme.primary} />}
                                   </TouchableOpacity>
                               ))}
                               
                               {/* Custom Title Option */}
                               {CUSTOM_CAPACITY[selectedRank] !== undefined && (
                                   <TouchableOpacity 
                                     style={[styles.rankItem, { backgroundColor: theme.background, borderColor: isCustomTitle ? theme.primary : theme.border, borderStyle: 'dashed' }]}
                                     onPress={() => {
                                         setIsCustomTitle(true);
                                         setSelectedTitle(null);
                                     }}
                                     disabled={customRankCounts[selectedRank] >= CUSTOM_CAPACITY[selectedRank]}
                                   >
                                       <MaterialCommunityIcons name="pencil-plus" size={20} color={isCustomTitle ? theme.primary : theme.textMuted} />
                                       <View style={{ flex: 1 }}>
                                           <Text style={[styles.rankLabel, { color: theme.text }]}>MANUAL ROLE ENTRY</Text>
                                           <Text style={{ color: theme.textMuted, fontSize: 9 }}>Available: {CUSTOM_CAPACITY[selectedRank] - (customRankCounts[selectedRank] || 0)} slots</Text>
                                       </View>
                                       {isCustomTitle && <MaterialCommunityIcons name="check-decagram" size={20} color={theme.primary} />}
                                   </TouchableOpacity>
                               )}
                           </ScrollView>

                           {isCustomTitle && (
                               <View style={{ marginTop: 15 }}>
                                   <Text style={[styles.stepLabel, { color: theme.textMuted, marginBottom: 8 }]}>SPECIFY CUSTOM TITLE</Text>
                                   <TextInput 
                                       style={[styles.handleInput, { color: theme.text, borderColor: theme.primary, backgroundColor: theme.background }]}
                                       value={customTitle}
                                       onChangeText={val => setCustomTitle(val.slice(0, 30))}
                                       placeholder="e.g. CHIEF ARCHITECT"
                                       placeholderTextColor={theme.textMuted}
                                       autoCapitalize="characters"
                                   />
                                   <Text style={{ textAlign: 'right', fontSize: 9, color: theme.textMuted, marginTop: 4 }}>{customTitle.length}/30 CHARS</Text>
                               </View>
                           )}

                           {(selectedTitle || (isCustomTitle && customTitle.trim().length > 2)) && (
                               <TouchableOpacity 
                                 style={[styles.primaryBtn, { backgroundColor: theme.primary, marginTop: 15 }]}
                                 onPress={() => setAppointStep(4)}
                               >
                                  <Text style={styles.primaryBtnText}>FINAL AUTHORIZATION</Text>
                               </TouchableOpacity>
                           )}
                      </View>
                  )}

                  {/* STEP 4: AUTHORIZATION */}
                   {appointStep === 4 && targetUser && (selectedTitle || isCustomTitle) && (
                       <View style={styles.flowStep}>
                           <Text style={[styles.stepLabel, { color: theme.textMuted }]}>BIO-SIGNATURE REQUIRED</Text>
                           <View style={styles.authReview}>
                               <Text style={{ color: theme.text, fontSize: 16, fontWeight: 'bold' }}>APPOINTING {targetUser.name.toUpperCase()}</Text>
                               <Text style={{ color: theme.primary, fontSize: 14, fontWeight: '900' }}>AS {(isCustomTitle ? customTitle : selectedTitle || '').toUpperCase()}</Text>
                           </View>
                          
                          <TouchableOpacity 
                            style={[styles.holdBtn, { borderColor: theme.primary }]}
                            onPressIn={handleHoldStart}
                            onPressOut={handleHoldEnd}
                            activeOpacity={0.8}
                          >
                            <RNAnimated.View style={[styles.holdProgress, { 
                                width: `${holdProgress * 100}%`, 
                                backgroundColor: theme.primary,
                                opacity: 0.3 
                            }]} />
                            <MaterialCommunityIcons name="fingerprint" size={48} color={theme.primary} />
                            <Text style={[styles.holdText, { color: theme.primary }]}>HOLD TO AUTHORIZE</Text>
                          </TouchableOpacity>
                          <Text style={{ color: theme.textMuted, fontSize: 10, textAlign: 'center', marginTop: 10 }}>Press and hold to confirm official transmittal</Text>
                      </View>
                  )}
              </View>
          </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function ResourceBar({ children }: { children: React.ReactNode }) {
    return <View style={styles.resourceBar}>{children}</View>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerIcon: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginLeft: 10 },
  scrollContent: { paddingTop: 60 },
  header: { alignItems: 'center', padding: 20 },
  avatarContainer: { position: 'relative', marginBottom: 15 },
  avatar: { width: 120, height: 120, borderRadius: 60, borderWidth: 4 },
  uploadOverlay: { position: 'absolute', width: 120, height: 120, borderRadius: 60, justifyContent: 'center', alignItems: 'center', zIndex: 1 },
  badgeContainer: { position: 'absolute', bottom: 5, right: 5, width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center', borderWidth: 3, zIndex: 2 },
  name: { fontSize: 28, fontWeight: '900', letterSpacing: -1 },
  bio: { fontSize: 16, marginTop: 5, textAlign: 'center', maxWidth: '80%' },
  resourceBar: { flexDirection: 'row', gap: 15, marginTop: 25, width: '100%' },
  resourceItem: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 15, gap: 10 },
  resVal: { fontSize: 18, fontWeight: 'bold' },
  resLabel: { fontSize: 10, fontWeight: '800', opacity: 0.6, color: '#013340' },
  statsGrid: { flexDirection: 'row', padding: 20, gap: 15 },
  statBox: { flex: 1, padding: 20, borderRadius: 20, borderWidth: 1, alignItems: 'center' },
  statValue: { fontSize: 24, fontWeight: 'bold' },
  statLabel: { fontSize: 12, opacity: 0.6, marginTop: 4, color: '#013340' },
  sectionTitle: { fontSize: 20, fontWeight: 'bold', marginHorizontal: 20, marginTop: 10, marginBottom: 15 },
  badgeScroll: { paddingHorizontal: 20, gap: 15 },
  statusCard: { padding: 16, borderRadius: 15, borderWidth: 1 },
  rankIconCircle: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  statusRank: { fontSize: 18, fontWeight: 'bold', letterSpacing: 1 },
  divider: { height: 1, width: '100%' },
  titleTag: { flexDirection: 'row', alignItems: 'center' },
  badgeCard: { width: 120, height: 140, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, padding: 10 },
  badgeName: { fontSize: 10, fontWeight: 'bold', marginTop: 10, textAlign: 'center' },
  settingsSection: { marginTop: 30, paddingHorizontal: 20 },
  actionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 20, gap: 15 },
  actionText: { fontSize: 16, fontWeight: '600' },
  brandChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, marginBottom: 15 },
  propertyScroll: { paddingHorizontal: 20, gap: 15 },
  propertyCard: { width: 140, height: 160, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, padding: 10 },
  propertyName: { fontSize: 14, fontWeight: '900', marginTop: 15, textAlign: 'center' },
  propertyLoc: { fontSize: 10, marginTop: 2 },
  propertyBadge: { marginTop: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  appointSection: { padding: 20 },
  appointCard: { padding: 20, borderRadius: 24, borderWidth: 2, borderStyle: 'dashed' },
  appointHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  appointTitle: { fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  appointSubtitle: { fontSize: 12, lineHeight: 18 },
  authBadge: { alignSelf: 'flex-start', marginTop: 15, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '90%', borderRadius: 32, padding: 25 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 25 },
  modalTitle: { fontSize: 20, fontWeight: '900' },
  flowStep: { gap: 15 },
  stepLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  handleInput: { height: 50, borderRadius: 15, borderWidth: 1, paddingHorizontal: 20, fontSize: 16, fontWeight: 'bold' },
  primaryBtn: { height: 50, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  primaryBtnText: { fontWeight: '900', letterSpacing: 1, color: '#fff' },
  rankItem: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 15, borderWidth: 1, marginBottom: 10, gap: 12 },
  rankDot: { width: 10, height: 10, borderRadius: 5 },
  rankLabel: { fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
  authReview: { alignItems: 'center', gap: 5, padding: 20, backgroundColor: 'rgba(0,0,0,0.05)', borderRadius: 20 },
  holdBtn: { height: 120, borderRadius: 25, borderWidth: 2, justifyContent: 'center', alignItems: 'center', overflow: 'hidden', marginTop: 20 },
  holdProgress: { position: 'absolute', left: 0, top: 0, height: '100%' },
  holdText: { fontSize: 12, fontWeight: '900', marginTop: 10 },
});

