import { View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView, Alert, Image, Modal, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useState, useEffect } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, addDoc, query, where, orderBy, getDoc, doc, writeBatch, deleteDoc, updateDoc } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { HeaderCard } from '@/components/ui/HeaderCard';
import { formatTimeAgo, getRankInfo, parseLocationId, formatLocation } from '@/lib/utils';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { ActivityIndicator } from 'react-native';
import { PostCard } from '@/components/PostCard';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useLocation } from '@/contexts/LocationContext';
import { Image as RNImage } from 'react-native';

const DEFAULT_AVATAR = RNImage.resolveAssetSource(require('@/assets/images/android-icon-monochrome.png')).uri;
import { BuildingGraphic } from '@/components/BuildingGraphic';
import { FloorModule } from '@/components/FloorModule';

export default function CreationsScreen() {
  const [activeTab, setActiveTab] = useState('create');
  const [myStructures, setMyStructures] = useState<any[]>([]);
  const [myPosts, setMyPosts] = useState<any[]>([]);
  const [isPolling, setIsPolling] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [middleAction, setMiddleAction] = useState<'broadcast' | 'validate'>('broadcast');
  const [detailModal, setDetailModal] = useState(false);
  const [selectedStructure, setSelectedStructure] = useState<any>(null);
  const [activeFloor, setActiveFloor] = useState<number | null>(null);
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [postText, setPostText] = useState('');
  const [postImage, setPostImage] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<string | undefined>(undefined);
  const [isUploading, setIsUploading] = useState(false);
  const { scoutLocation, scoutPath, scoutLevel } = useLocation();
  const [selectedScope, setSelectedScope] = useState({ type: 'republic', id: 'global', label: 'Republic' });
  const router = useRouter();

  const pickMedia = async () => {
    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      allowsEditing: true,
      videoMaxDuration: 30,
      quality: 1,
    });

    if (!result.canceled) {
      try {
        setIsUploading(true);
        const resourceType = result.assets[0].type === 'video' ? 'video' : 'image';
        const cloudinaryUrl = await uploadToCloudinary(result.assets[0].uri, resourceType);
        setPostImage(cloudinaryUrl);
        setMediaType(result.assets[0].type || undefined);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        Alert.alert('Upload Failed', 'Could not upload media to Cloudinary');
      } finally {
        setIsUploading(false);
      }
    }
  };



  useEffect(() => {
    if (!user) return;

    const structuresRef = collection(db, 'structures');
    const qStructures = query(structuresRef, where('ownerId', '==', user.id));
    
    const unsubStructures = onSnapshot(qStructures, async (snap) => {
      const docs = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      
      const enhancedStructs = docs.map((s: any) => {
           const dStr = s.districtName || s.districtId;
           const cStr = s.countyName || s.countyId;
           const vStr = s.villageName || s.villageId;
           
           return { ...s, locationString: formatLocation(dStr, cStr, vStr) };
      });
      
      setMyStructures(enhancedStructs);
    });

    const postsRef = collection(db, 'posts');
    const qPosts = query(postsRef, where('userId', '==', user.id));

    const unsubPosts = onSnapshot(qPosts, (snap) => {
      const filtered = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      const sorted = filtered.sort((a: any, b: any) => (b.createdAt || 0) - (a.createdAt || 0));
      setMyPosts(sorted);
    });

    return () => {
        unsubStructures();
        unsubPosts();
    };
  }, [user]);

  const handleDemolish = async (structure: any) => {
      Alert.alert(
          'Demolish Structure',
          `Are you absolutely sure you want to demolish ${structure.name}? This cannot be undone.`,
          [
              { text: 'Cancel', style: 'cancel' },
              { 
                  text: 'Demolish', 
                  style: 'destructive',
                  onPress: async () => {
                      try {
                          const batch = writeBatch(db);
                          batch.delete(doc(db, 'structures', structure.id));
                          
                          for (let i = 1; i <= structure.floors; i++) {
                              batch.delete(doc(db, `structures/${structure.id}/floors/${i}`));
                          }
                          
                          if (user?.homeStructureId === structure.id && user?.id) {
                              batch.update(doc(db, 'users', user.id), {
                                  homeStructureId: null,
                                  homeFloorId: null,
                                  homeDistrictId: null,
                                  homeCountyId: null,
                                  homeVillageId: null,
                              });
                          }
                          
                          await batch.commit();
                          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                          setDetailModal(false);
                      } catch (error) {
                          Alert.alert('Error', 'Failed to demolish structure.');
                          console.error('Demolish error:', error);
                      }
                  }
              }
          ]
      );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
      <HeaderCard 
         icon="cube-scan" 
         title="CREATIONS" 
         subtitle="Your buildings and posts" 
      />

      <View style={[styles.branchSwitcher, { backgroundColor: theme.card, borderColor: theme.border }]}>
         <TouchableOpacity 
             onPress={() => setActiveTab('create')}
             style={[styles.branchTab, activeTab === 'create' && { backgroundColor: theme.primary }]}
         >
             <MaterialCommunityIcons name="pencil" size={20} color={activeTab === 'create' ? theme.primaryText : theme.textMuted} />
             <Text style={[styles.branchTabText, { color: activeTab === 'create' ? theme.primaryText : theme.textMuted }]}>NEW POST</Text>
         </TouchableOpacity>
         <TouchableOpacity 
             onPress={() => setActiveTab('posts')}
             style={[styles.branchTab, activeTab === 'posts' && { backgroundColor: theme.primary }]}
         >
             <MaterialCommunityIcons name="send" size={20} color={activeTab === 'posts' ? theme.primaryText : theme.textMuted} />
             <Text style={[styles.branchTabText, { color: activeTab === 'posts' ? theme.primaryText : theme.textMuted }]}>HISTORY</Text>
         </TouchableOpacity>
         <TouchableOpacity 
             onPress={() => setActiveTab('structures')}
             style={[styles.branchTab, activeTab === 'structures' && { backgroundColor: theme.primary }]}
         >
             <MaterialCommunityIcons name="office-building" size={20} color={activeTab === 'structures' ? theme.primaryText : theme.textMuted} />
             <Text style={[styles.branchTabText, { color: activeTab === 'structures' ? theme.primaryText : theme.textMuted }]}>BUILDINGS</Text>
         </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={styles.panel}>
        {activeTab === 'create' && (
          <View>
            <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="pencil-box-outline" size={24} color={theme.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>What is on your mind?</Text>
            </View>

            {/* AUDIENCE SELECTOR */}
            <View style={{ marginBottom: 15 }}>
                <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: 'bold', marginBottom: 8, letterSpacing: 0.5 }}>TARGET AUDIENCE</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    <TouchableOpacity 
                        style={[styles.scopeChip, selectedScope.type === 'republic' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                        onPress={() => setSelectedScope({ type: 'republic', id: 'global', label: 'Republic' })}
                    >
                        <MaterialCommunityIcons name="earth" size={14} color={selectedScope.type === 'republic' ? theme.primaryText : theme.text} />
                        <Text style={[styles.scopeText, { color: selectedScope.type === 'republic' ? theme.primaryText : theme.text }]}>Republic</Text>
                    </TouchableOpacity>

                    {scoutPath.length > 0 && (
                        <TouchableOpacity 
                            style={[styles.scopeChip, selectedScope.type === 'district' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                            onPress={() => setSelectedScope({ type: 'district', id: scoutPath[0].id, label: scoutPath[0].label })}
                        >
                            <MaterialCommunityIcons name="office-building-marker" size={14} color={selectedScope.type === 'district' ? theme.primaryText : theme.text} />
                            <Text style={[styles.scopeText, { color: selectedScope.type === 'district' ? theme.primaryText : theme.text }]}>{scoutPath[0].label}</Text>
                        </TouchableOpacity>
                    )}

                    {scoutPath.length > 1 && (
                        <TouchableOpacity 
                            style={[styles.scopeChip, selectedScope.type === 'county' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                            onPress={() => setSelectedScope({ type: 'county', id: scoutPath[1].id, label: scoutPath[1].label })}
                        >
                            <MaterialCommunityIcons name="city-variant-outline" size={14} color={selectedScope.type === 'county' ? theme.primaryText : theme.text} />
                            <Text style={[styles.scopeText, { color: selectedScope.type === 'county' ? theme.primaryText : theme.text }]}>{scoutPath[1].label}</Text>
                        </TouchableOpacity>
                    )}

                    {scoutPath.length > 2 && (
                        <TouchableOpacity 
                            style={[styles.scopeChip, selectedScope.type === 'village' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                            onPress={() => setSelectedScope({ type: 'village', id: scoutPath[2].id, label: scoutPath[2].label })}
                        >
                            <MaterialCommunityIcons name="home-group" size={14} color={selectedScope.type === 'village' ? theme.primaryText : theme.text} />
                            <Text style={[styles.scopeText, { color: selectedScope.type === 'village' ? theme.primaryText : theme.text }]}>{scoutPath[2].label}</Text>
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity 
                        style={[styles.scopeChip, selectedScope.type === 'plot' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                        onPress={() => setSelectedScope({ type: 'plot', id: `${scoutLocation.q},${scoutLocation.r}`, label: `Plot ${scoutLocation.q},${scoutLocation.r}` })}
                    >
                        <MaterialCommunityIcons name="map-marker-radius" size={14} color={selectedScope.type === 'plot' ? theme.primaryText : theme.text} />
                        <Text style={[styles.scopeText, { color: selectedScope.type === 'plot' ? theme.primaryText : theme.text }]}>Plot {scoutLocation.q},{scoutLocation.r}</Text>
                    </TouchableOpacity>
                </ScrollView>
            </View>

                <View style={[styles.glassCard, { backgroundColor: theme.glassBackground, borderColor: theme.border }]}>
                    <TextInput 
                        placeholder="Tell the Republic about your new project..." 
                        placeholderTextColor={theme.textMuted} 
                        style={[styles.input, { backgroundColor: theme.card, color: theme.text, height: 120, borderColor: theme.border, borderWidth: 1.5 }]} 
                        multiline 
                        value={postText}
                        onChangeText={setPostText}
                        selectionColor={theme.primary}
                    />
                </View>

                {isPolling && (
                    <View style={{ marginTop: 10, gap: 10 }}>
                        <Text style={{ color: theme.primary, fontWeight: 'bold', fontSize: 12 }}>POLL OPTIONS</Text>
                        {pollOptions.map((opt, i) => (
                            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <TextInput 
                                    style={[styles.input, { flex: 1, height: 44, marginVertical: 0, paddingVertical: 0 }]}
                                    placeholder={`Option ${i + 1}`}
                                    placeholderTextColor={theme.textMuted}
                                    value={opt}
                                    onChangeText={(txt) => {
                                        const next = [...pollOptions];
                                        next[i] = txt;
                                        setPollOptions(next);
                                    }}
                                />
                                {pollOptions.length > 2 && (
                                    <TouchableOpacity onPress={() => setPollOptions(pollOptions.filter((_, idx) => idx !== i))}>
                                        <MaterialCommunityIcons name="minus-circle-outline" size={20} color={theme.error} />
                                    </TouchableOpacity>
                                )}
                            </View>
                        ))}
                        {pollOptions.length < 5 && (
                            <TouchableOpacity 
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
                                onPress={() => setPollOptions([...pollOptions, ''])}
                            >
                                <MaterialCommunityIcons name="plus" size={16} color={theme.primary} />
                                <Text style={{ color: theme.primary, fontWeight: 'bold', fontSize: 12 }}>ADD OPTION</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                {postImage && (
                    <View style={{position: 'relative', marginTop: 10}}>
                        {mediaType === 'video' ? (
                            <View style={{width: '100%', height: 150, borderRadius: 10, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center'}}>
                                <MaterialCommunityIcons name="play-circle-outline" size={40} color="#fff" />
                                <Text style={{color: '#fff', marginTop: 5}}>Video Attached</Text>
                            </View>

                        ) : (
                            <Image source={{uri: postImage}} style={{width: '100%', height: 150, borderRadius: 10}} resizeMode="cover" />
                        )}
                        <TouchableOpacity 
                            style={{position: 'absolute', top: 5, right: 5, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 15, padding: 5}}
                            onPress={() => {
                                setPostImage(null);
                                setMediaType(undefined);
                            }}
                        >
                            <MaterialCommunityIcons name="close" size={16} color="#fff" />
                        </TouchableOpacity>
                    </View>
                )}
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    <TouchableOpacity 
                        style={[styles.actionIcon, { backgroundColor: theme.primary + '15' }]}
                        onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            pickMedia();
                        }}
                    >
                        <MaterialCommunityIcons name="image-outline" size={20} color={theme.primary} />
                    </TouchableOpacity>

                    <TouchableOpacity 
                        style={[styles.actionIcon, { backgroundColor: isPolling ? theme.primary : theme.primary + '15' }]}
                        onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            setIsPolling(!isPolling);
                        }}
                        disabled={isUploading}
                    >
                        <MaterialCommunityIcons name="poll" size={20} color={isPolling ? theme.primaryText : theme.primary} />
                    </TouchableOpacity>

                    <TouchableOpacity 
                        style={[styles.actionIcon, { backgroundColor: middleAction === 'validate' ? theme.primary : theme.primary + '15' }]}
                        onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            setMiddleAction(middleAction === 'validate' ? 'broadcast' : 'validate');
                        }}
                        disabled={isUploading}
                    >
                        <MaterialCommunityIcons 
                            name={middleAction === 'validate' ? "shield-check" : "shield-outline"} 
                            size={20} 
                            color={middleAction === 'validate' ? theme.primaryText : theme.primary} 
                        />
                    </TouchableOpacity>
                </View>
                {isUploading && (
                    <View style={styles.uploadProgress}>
                        <ActivityIndicator color={theme.primary} />
                        <View style={styles.progressBarBackground}>
                            <View style={styles.progressBarFill} />
                        </View>
                    </View>
                )}
                <TouchableOpacity 
                style={[styles.button, { backgroundColor: theme.primary, shadowColor: theme.primary, shadowOpacity: 0.3, opacity: isUploading ? 0.6 : 1 }]}
                disabled={isUploading || (!postText.trim() && !postImage)}
                onPress={async () => {
                    if (!postText.trim() && !postImage) return;
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    await addDoc(collection(db, 'posts'), {
                        userId: user?.id,
                        username: user?.username || 'Citizen',
                        content: postText.trim(),
                        geospatialScope: selectedScope,
                        ...(postImage ? { image: postImage, mediaType: mediaType } : {}),
                        ...(isPolling ? { poll: { options: pollOptions.filter(o => !!o), endorsements: pollOptions.filter(o => !!o).map(() => 0) } } : {}),
                        avatar: user?.avatar || DEFAULT_AVATAR,
                        comments: 0,
                        reposts: 0,
                        keeps: 0,
                        middleAction: middleAction,
                        validationScore: 0,
                        validators: [],
                        createdAt: Date.now()
                    });
                    setPostText('');
                    setPostImage(null);
                    setMediaType(undefined);
                    setIsPolling(false);
                    setPollOptions(['', '']);
                    setActiveTab('posts');
                }}
            >
                <Text style={[styles.buttonText, { color: theme.primaryText }]}>SHARE NOW</Text>
            </TouchableOpacity>
          </View>
        )}
        {activeTab === 'posts' && (
          <View>
            <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="send-outline" size={24} color={theme.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>My History</Text>
            </View>
            <Text style={{ color: theme.textMuted, marginBottom: 15, fontSize: 13 }}>Below are all the updates you have shared.</Text>
            {myPosts.length === 0 ? (
                <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>Nothing shared yet.</Text>
            ) : (
                <View style={{ gap: 15 }}>
                  {myPosts.map((p) => (
                      <PostCard key={p.id} post={p} allowDelete={true} />
                  ))}
                </View>
            )}
          </View>
        )}
        {activeTab === 'structures' && (
          <View>
            <View style={styles.sectionHeader}>
                <MaterialCommunityIcons name="office-building-outline" size={24} color={theme.primary} />
                <Text style={[styles.sectionTitle, { color: theme.text }]}>My Buildings</Text>
            </View>
            {myStructures.length === 0 ? (
                <View style={{ alignItems: 'center', marginTop: 40 }}>
                     <MaterialCommunityIcons name="office-building-marker-outline" size={60} color={theme.textMuted} />
                     <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 20 }}>You haven&apos;t built anything yet.</Text>
                     <TouchableOpacity 
                        style={[styles.button, { backgroundColor: theme.primary, paddingHorizontal: 30, marginTop: 20 }]}
                        onPress={() => router.push('/map')}
                     >
                        <Text style={{ color: theme.primaryText, fontWeight: 'bold' }}>Go to Map</Text>
                     </TouchableOpacity>
                </View>
            ) : (
                myStructures.map(s => (
                    <TouchableOpacity 
                        key={s.id} 
                        style={[styles.proposalCard, { backgroundColor: theme.card, borderColor: theme.border }]} 
                        onPress={() => {
                            setSelectedStructure(s);
                            setDetailModal(true);
                        }}
                    >
                        <View style={styles.proposalHeader}>
                            <Text style={[styles.proposalTitle, { color: theme.text }]}>{s.name} ({s.floors} Floors)</Text>
                            <View style={{ alignItems: 'flex-end', gap: 8 }}>
                                <View style={[styles.statusBadge, { backgroundColor: theme.primary + '15' }]}>
                                    <Text style={{ color: theme.primary, fontSize: 10, fontWeight: 'bold' }}>ACTIVE</Text>
                                </View>
                                <TouchableOpacity onPress={() => handleDemolish(s)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
                                    <MaterialCommunityIcons name="home-remove-outline" size={14} color={theme.error} />
                                    <Text style={{ color: theme.error, fontSize: 10, fontWeight: 'bold' }}>DEMOLISH</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                        <Text style={[styles.proposalDesc, { color: theme.textMuted }]} numberOfLines={1}>{s.locationString || `Located at Plot: q=${s.q}, r=${s.r}`}</Text>
                        
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                                <MaterialCommunityIcons name="account-group-outline" size={16} color={theme.primary} />
                                <Text style={{ color: theme.textMuted, fontSize: 12 }}>Check Tenants</Text>
                            </View>
                            <TouchableOpacity 
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: theme.primary + '15', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 }}
                                onPress={() => {
                                    router.push({
                                        pathname: '/map',
                                        params: { 
                                            targetDistrictId: s.districtId, targetDistrictName: s.districtName,
                                            targetCountyId: s.countyId, targetCountyName: s.countyName,
                                            targetVillageId: s.villageId, targetVillageName: s.villageName
                                        }
                                    });
                                }}
                            >
                                <MaterialCommunityIcons name="map-marker-right-outline" size={14} color={theme.primary} />
                                <Text style={{ color: theme.primary, fontSize: 12, fontWeight: 'bold' }}>VISIT VILLAGE</Text>
                            </TouchableOpacity>
                        </View>
                    </TouchableOpacity>
                ))
            )}
          </View>
        )}
      </ScrollView>

      <Modal visible={detailModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { backgroundColor: theme.background, borderColor: theme.primary, borderWidth: 1 }]}>
                <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20}}>
                    <Text style={[styles.modalTitle, { color: theme.text }]}>{selectedStructure?.name}</Text>
                    <TouchableOpacity onPress={() => setDetailModal(false)}>
                        <Text style={{color: theme.error, fontWeight: 'bold'}}>Close</Text>
                    </TouchableOpacity>
                </View>

                {selectedStructure && (
                     <View style={{ marginTop: 10 }}>
                         <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 10 }}>ARCHITECTURE PREVIEW</Text>
                         <BuildingGraphic 
                            structureId={selectedStructure.id} 
                            floorsCount={selectedStructure.floors} 
                            ownerId={selectedStructure.ownerId} 
                            onFloorPress={(floorNum) => {
                                setDetailModal(false);
                                setActiveFloor(floorNum);
                            }}
                         />
                     </View>
                )}
            </View>
        </View>
      </Modal>

      {activeFloor !== null && selectedStructure && (
          <View style={StyleSheet.absoluteFill}>
              <FloorModule 
                  structureId={selectedStructure.id} 
                  floorNumber={activeFloor} 
                  onClose={() => setActiveFloor(null)} 
              />
          </View>
      )}

      <View style={{ height: insets.bottom + 20 }} />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  branchSwitcher: { flexDirection: 'row', borderRadius: 20, padding: 4, borderWidth: 1, marginHorizontal: 20, marginBottom: 15 },
  branchTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 16 },
  branchTabText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  content: { flex: 1 },
  panel: { paddingHorizontal: 20, paddingBottom: 100 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, marginBottom: 15 },
  sectionTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  input: { padding: 15, borderRadius: 16, marginVertical: 10, height: 120, textAlignVertical: 'top', fontSize: 16, lineHeight: 24 },
  button: { padding: 18, borderRadius: 16, alignItems: 'center', marginTop: 15, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.2, shadowRadius: 10, elevation: 4 },
  buttonText: { fontWeight: '900', fontSize: 13, letterSpacing: 1 },
  glassCard: { padding: 20, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, marginBottom: 25 },
  proposalCard: { padding: 20, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, marginBottom: 15 },
  proposalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  proposalTitle: { fontSize: 18, fontWeight: '800', flex: 1, marginRight: 10, letterSpacing: -0.4 },
  proposalDesc: { fontSize: 15, lineHeight: 22, fontWeight: '400', marginBottom: 20 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  actionIcon: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  uploadProgress: { flexDirection: 'row', alignItems: 'center', marginTop: 15, padding: 10, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.03)' },
  progressBarBackground: { flex: 1, height: 4, backgroundColor: '#e0e0e0', borderRadius: 2, marginLeft: 10 },
  progressBarFill: { width: '50%', height: '100%', backgroundColor: '#3b82f6', borderRadius: 2 },
  scopeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(150,150,150,0.2)' },
  scopeText: { fontSize: 12, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 20 },
  modalContent: { padding: 20, borderRadius: 12 },
  modalTitle: { fontSize: 22, fontWeight: 'bold', marginBottom: 5 },
  detailCard: { padding: 15, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.03)', marginBottom: 10 },
  previewContainer: { marginTop: 10, padding: 12, borderRadius: 12 },
  previewText: { fontSize: 16 }

});
