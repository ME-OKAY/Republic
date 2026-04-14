import { View, Text, StyleSheet, Image, TouchableOpacity, Share, Alert, TextInput, ActivityIndicator, Pressable, Modal, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/contexts/ThemeContext';
import { db } from '@/lib/firebase';
import { doc, updateDoc, collection, addDoc, onSnapshot, deleteDoc, query, where, getDocs, setDoc, getDoc } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';
import * as Haptics from 'expo-haptics';
import { useState, useEffect } from 'react';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { formatTimeAgo, getRankInfo, parseLocationId, formatLocation } from '@/lib/utils';

const DEFAULT_AVATAR = Image.resolveAssetSource(require('@/assets/images/android-icon-monochrome.png')).uri;

export function PostCard({ 
    post, 
    onCommentPress, 
    showComments: externalShowComments, 
    onToggleComments,
    allowDelete = false,
    isActive = false,
    onRemoveKeep
}: { 
    post: any, 
    onCommentPress?: () => void, 
    showComments?: boolean, 
    onToggleComments?: () => void,
    allowDelete?: boolean,
    isActive?: boolean,
    onRemoveKeep?: () => void
}) {
  const isTabFocused = useIsFocused();
  const { theme } = useTheme();
  const { user: authUser } = useAuth();
  const insets = useSafeAreaInsets();
  const [isKeeping, setIsKeeping] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [internalShowComments, setInternalShowComments] = useState(false);
  const isCommentsOpen = externalShowComments !== undefined ? externalShowComments : internalShowComments;
  
  // Real-time synchronization for the post itself (Polls, Counts, etc.)
  const [currentPost, setCurrentPost] = useState(post);
  
  useEffect(() => {
      const unsubPost = onSnapshot(doc(db, 'posts', post.id), (snap) => {
          if (snap.exists()) {
              setCurrentPost({ ...snap.data(), id: snap.id });
          }
      });
      return () => unsubPost();
  }, [post.id]);

  const [commentsList, setCommentsList] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  
  const [showKeepModal, setShowKeepModal] = useState(false);
  const [ownedStructures, setOwnedStructures] = useState<any[]>([]);
  const [selectedStructForKeep, setSelectedStructForKeep] = useState<any>(null);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [selectedUserProfile, setSelectedUserProfile] = useState<any>(null);
  const [authorProfile, setAuthorProfile] = useState<any>(null);
  const [isFetchingProfile, setIsFetchingProfile] = useState(false);

  useEffect(() => {
    if (!post.userId) return;
    
    // Fetch author profile once to ensure latest avatar/username
    const fetchAuthorInfo = async () => {
        try {
            const uDoc = await getDoc(doc(db, 'users', post.userId));
            if (uDoc.exists()) {
                setAuthorProfile(uDoc.data());
            }
        } catch (e) {
            console.warn("Could not fetch latest author info for post", post.id);
        }
    };
    fetchAuthorInfo();
  }, [post.userId]);

  const handleOpenProfile = async () => {
    if (!post.userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setIsFetchingProfile(true);
    try {
      const uDoc = await getDoc(doc(db, 'users', post.userId));
      if (uDoc.exists()) {
        const userData = uDoc.data();
        
        // Construct human-readable home address: Building • Village • County • District
        const dStr = userData.homeDistrictName || userData.homeDistrictId;
        const cStr = userData.homeCountyName || userData.homeCountyId;
        const vStr = userData.homeVillageName || userData.homeVillageId;
        
        const homeString = formatLocation(dStr, cStr, vStr);
        
        setSelectedUserProfile({ ...userData, id: uDoc.id, homeString });
        setShowProfileModal(true);
      }
    } catch (error) {
      console.error("Failed to fetch profile", error);
    } finally {
      setIsFetchingProfile(false);
    }
  };

  const toggleFocus = () => {
    if (!hasMedia || isRaw) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsFocused(!isFocused);
  };

  const handleToggleComments = () => {
    if (onToggleComments) onToggleComments();
    else setInternalShowComments(!internalShowComments);
  };

  useEffect(() => {
    if (!isCommentsOpen) return;
    const q = query(collection(db, 'comments'), where('postId', '==', currentPost.id));
    const unsub = onSnapshot(q, (snapshot) => {
      const allComments = snapshot.docs.map((d) => ({ ...d.data(), id: d.id }));
      // Sort in memory to avoid needing a Firestore composite index
      const sorted = allComments.sort((a: any, b: any) => (a.createdAt || 0) - (b.createdAt || 0));
      setCommentsList(sorted);
    });
    return () => unsub();
  }, [isCommentsOpen, currentPost.id]);

  const handleAddComment = async () => {
    if (!commentText.trim() || !authUser) return;
    const newComment = {
      postId: currentPost.id,
      userId: authUser.id,
      username: authUser.username,
      avatar: authUser.avatar,
      content: commentText.trim(),
      createdAt: Date.now()
    };
    setCommentText('');
    await addDoc(collection(db, 'comments'), newComment);
    await updateDoc(doc(db, 'posts', currentPost.id), {
      comments: (currentPost.comments || 0) + 1
    });
  };

  const handleKeep = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!authUser) return;
    
    if (isKeeping) {
        setIsKeeping(false);
        await updateDoc(doc(db, 'posts', currentPost.id), {
            keeps: Math.max(0, (currentPost.keeps || 0) - 1)
        });
    } else {
        setShowKeepModal(true);
        // Fetch owned structures
        try {
            const q = query(collection(db, 'structures'), where('ownerId', '==', authUser.id));
            const snap = await getDocs(q);
            setOwnedStructures(snap.docs.map(d => ({ ...d.data(), id: d.id })));
        } catch (error) {
            console.error("Failed to load structures for keeping", error);
        }
    }
  };

  const handleBroadcast = async () => {
    try {
      const result = await Share.share({
        message: `${currentPost.username}: ${currentPost.content}`,
      });
      if (result.action === Share.sharedAction) {
        await updateDoc(doc(db, 'posts', currentPost.id), {
            reposts: (currentPost.reposts || 0) + 1
        });
      }
    } catch (error) {
      console.log(error);
    }
  };

  const handleValidate = async () => {
    if (!authUser) {
      Alert.alert('Sign In', 'Only citizens of the Republic can sign the protocol.');
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    
    const validators = currentPost.validators || [];
    const userId = authUser.id;
    let newValidators = [...validators];
    
    if (validators.includes(userId)) {
      newValidators = validators.filter((id: string) => id !== userId);
    } else {
      newValidators.push(userId);
    }
    
    try {
      await updateDoc(doc(db, 'posts', currentPost.id), {
        validators: newValidators,
        validationScore: newValidators.length
      });
    } catch (e) {
      console.error(e);
    }
  };
  
  const handleDelete = async () => {
    Alert.alert(
      'Delete Post',
      'Are you sure you want to permanently delete this transmission?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Delete', 
          style: 'destructive', 
          onPress: async () => {
            try {
              await deleteDoc(doc(db, 'posts', currentPost.id));
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            } catch {
              Alert.alert('Error', 'Failed to delete post.');
            }
          } 
        }
      ]
    );
  };

  const hasMedia = !!currentPost.image;
  const isRaw = currentPost.mediaType === 'raw';
  const tColor = hasMedia && !isRaw ? '#FFFFFF' : theme.text;
  const tMuted = hasMedia && !isRaw ? 'rgba(255,255,255,0.7)' : theme.textMuted;
  const tBorder = hasMedia && !isRaw ? 'rgba(255,255,255,0.2)' : theme.border;
  const tCardBg = hasMedia && !isRaw ? '#000000' : theme.card;

  return (
    <View style={[
        styles.card, 
        { backgroundColor: tCardBg, shadowColor: theme.shadow, borderColor: tBorder, overflow: 'hidden' },
        hasMedia && !isRaw && { height: 450, padding: 0 } 
    ]}>
      {hasMedia && (
        <View style={StyleSheet.absoluteFillObject}>
          {currentPost.mediaType === 'video' ? (
            isActive ? <PostVideoPlayer uri={currentPost.image} isBackground shouldPlay={isActive && isTabFocused} showControls={isFocused} /> : (
                <View style={[StyleSheet.absoluteFillObject, { backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' }]}>
                    <ActivityIndicator color="#fff" />
                    <MaterialCommunityIcons name="play-circle-outline" size={48} color="rgba(255,255,255,0.4)" style={{ position: 'absolute' }} />
                </View>
            )
          ) : currentPost.mediaType === 'raw' ? (
            <View style={[StyleSheet.absoluteFillObject, { backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center' }]}>
                <MaterialCommunityIcons name="file-document-outline" size={64} color={theme.primary} />
                <Text style={{ color: theme.text, marginTop: 10, fontWeight: 'bold' }}>Text Attachment</Text>
            </View>
          ) : (
            <Image source={{ uri: currentPost.image }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
          )}
          
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: post.mediaType === 'raw' ? 'transparent' : isFocused ? 'transparent' : 'rgba(0,0,0,0.5)' }]} pointerEvents="none" />
          
          {/* TAP TO ENTER FOCUS (Only active when NOT focused) */}
          {!isFocused && (
            <Pressable 
              style={StyleSheet.absoluteFillObject} 
              onPress={toggleFocus}
            />
          )}

          {/* CAPTURE FOCUS HINTS OR CLOSE BUTTON */}
          {hasMedia && !isFocused && !isRaw && (
            <View style={{ position: 'absolute', top: 20, right: 20, backgroundColor: 'rgba(0,0,0,0.3)', padding: 6, borderRadius: 12 }}>
                <MaterialCommunityIcons name="arrow-expand-all" size={14} color="#fff" />
            </View>
          )}

          {isFocused && (
            <TouchableOpacity 
              style={{ position: 'absolute', top: 20, right: 20, backgroundColor: 'rgba(0,0,0,0.5)', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', zIndex: 100 }}
              onPress={toggleFocus}
            >
              <MaterialCommunityIcons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Header */}
      {!isFocused && (
        <View style={[styles.header, hasMedia && !isRaw && { padding: 20, paddingTop: 30 }]}>
            <TouchableOpacity 
                activeOpacity={0.7} 
                onPress={handleOpenProfile}
                style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
            >
                <View style={[styles.avatarWrapper, hasMedia && !isRaw && { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
                    <Image source={{ uri: authorProfile?.avatar || currentPost.avatar || DEFAULT_AVATAR }} style={styles.avatar} />
                </View>
                <View style={styles.headerText}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={[styles.username, { color: tColor }, hasMedia && !isRaw && styles.textShadow]}>{authorProfile?.name || currentPost.username || 'Citizen'}</Text>
                        {currentPost.middleAction === 'validate' && (currentPost.validationScore >= 100) && (
                            <MaterialCommunityIcons name="check-decagram" size={16} color={theme.primary} style={{ marginLeft: 4 }} />
                        )}
                        {currentPost.rank && !authorProfile?.hideRank && (
                            <View style={[styles.rankDot, { backgroundColor: getRankInfo(currentPost.rank).color, marginLeft: 6 }]} />
                        )}
                        {isFetchingProfile && <ActivityIndicator size="small" color={theme.primary} style={{ marginLeft: 8 }} />}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.time, { color: tMuted }, hasMedia && !isRaw && styles.textShadow]}>{formatTimeAgo(currentPost.createdAt)}</Text>
                        {currentPost.geospatialScope && currentPost.geospatialScope.type !== 'republic' && (
                            <View style={[styles.scopeBadge, { backgroundColor: hasMedia ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.05)' }]}>
                                <MaterialCommunityIcons 
                                    name={currentPost.geospatialScope.type === 'plot' ? 'map-marker' : (currentPost.geospatialScope.type === 'village' ? 'home-group' : 'office-building-marker')} 
                                    size={10} 
                                    color={tMuted} 
                                />
                                <Text style={[styles.scopeBadgeText, { color: tMuted }]}>{currentPost.geospatialScope.label.toUpperCase()}</Text>
                            </View>
                        )}
                    </View>
                </View>
            </TouchableOpacity>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {onRemoveKeep && (
                    <TouchableOpacity onPress={onRemoveKeep} style={{ padding: 10 }}>
                        <MaterialCommunityIcons name="eject-outline" size={20} color={tMuted} />
                    </TouchableOpacity>
                )}
                {allowDelete && authUser && (currentPost.username === authUser.username || currentPost.userId === authUser.id) && (
                    <TouchableOpacity onPress={handleDelete} style={{ padding: 10 }}>
                        <MaterialCommunityIcons name="delete-outline" size={20} color={hasMedia ? '#FF4B4B' : theme.error} />
                    </TouchableOpacity>
                )}
            </View>
        </View>
      )}

      {/* Body */}
      {!isFocused && (
        <View style={[styles.body, hasMedia && !isRaw && { paddingHorizontal: 20, flex: 1, justifyContent: 'flex-end', marginBottom: 20 }]}>
            <Text style={[styles.content, { color: tColor, marginBottom: currentPost.poll ? 15 : 0 }, hasMedia && !isRaw && styles.textShadow]}>{currentPost.content}</Text>
            
            {currentPost.poll && (
                <View style={styles.pollContainer}>
                    {currentPost.poll.options.map((option: string, index: number) => {
                        const pollData = currentPost.poll.endorsements || currentPost.poll.votes || [];
                        const totalEndorsements = pollData.reduce((a: number, b: number) => a + b, 0);
                        const percentage = totalEndorsements === 0 ? 0 : Math.round((pollData[index] / totalEndorsements) * 100);
                        const isAttributed = (currentPost.userAttributed !== undefined ? currentPost.userAttributed : currentPost.userVoted) === index;

                        return (
                            <TouchableOpacity 
                                key={index} 
                                style={[styles.pollOption, { borderColor: tBorder, backgroundColor: isAttributed ? theme.primary + '20' : 'transparent' }]}
                                onPress={async () => {
                                    if (currentPost.userAttributed !== undefined || currentPost.userVoted !== undefined) return;
                                    const pollData = currentPost.poll.endorsements || currentPost.poll.votes || [];
                                    const newEndorsements = [...pollData];
                                    newEndorsements[index] += 1;
                                    await updateDoc(doc(db, 'posts', currentPost.id), {
                                        poll: { ...currentPost.poll, endorsements: newEndorsements },
                                        userAttributed: index
                                    });
                                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                }}
                            >
                                <View style={[styles.pollProgress, { width: `${percentage}%`, backgroundColor: theme.primary + '15' }]} />
                                <Text style={[styles.pollText, { color: tColor }]}>{option}</Text>
                                {(currentPost.userAttributed !== undefined || currentPost.userVoted !== undefined) && (
                                    <Text style={[styles.pollPercentage, { color: tMuted }]}>{percentage}%</Text>
                                )}
                            </TouchableOpacity>
                        );
                    })}
                    <Text style={[styles.pollTotal, { color: tMuted }]}>
                        {(currentPost.poll.endorsements || currentPost.poll.votes || []).reduce((a: number, b: number) => a + b, 0)} endorsements
                    </Text>
                </View>
            )}
        </View>
      )}
      
      {/* Footer */}
      {!isFocused && (
        <View style={[
            styles.footer, 
            hasMedia && !isRaw ? styles.footerMedia : { borderTopColor: tBorder },
            hasMedia && !isRaw && { padding: 20, paddingBottom: 30 }
        ]}>
            <TouchableOpacity 
            style={[styles.actionButton, hasMedia && styles.glassButton]} 
            onPress={onCommentPress || handleToggleComments}
            >
            <MaterialCommunityIcons name="chat-outline" size={20} color={tMuted} />
            <Text style={[styles.actionLabel, { color: tMuted }]}>{currentPost.comments || 0}</Text>
            </TouchableOpacity>

            <TouchableOpacity 
                style={[styles.actionButton, hasMedia && styles.glassButton]} 
                onPress={currentPost.middleAction === 'validate' ? handleValidate : handleBroadcast}
            >
                {currentPost.middleAction === 'validate' ? (
                    <MaterialCommunityIcons 
                        name={currentPost.validators?.includes(authUser?.id) ? "shield-check" : "shield-check-outline"} 
                        size={20} 
                        color={currentPost.validators?.includes(authUser?.id) ? theme.primary : tMuted} 
                    />
                ) : (
                    <MaterialCommunityIcons name="export-variant" size={20} color={tMuted} />
                )}
                <Text style={[styles.actionLabel, { color: currentPost.middleAction === 'validate' && currentPost.validators?.includes(authUser?.id) ? theme.primary : tMuted }]}>
                    {currentPost.middleAction === 'validate' ? (currentPost.validationScore || 0) : (currentPost.reposts || 0)}
                </Text>
            </TouchableOpacity>

            <TouchableOpacity 
                style={[styles.keepButton, isKeeping ? { backgroundColor: theme.primary } : (hasMedia ? styles.glassButton : { backgroundColor: theme.primary + '15' })]} 
                onPress={handleKeep}
            >
            <MaterialCommunityIcons 
                name={isKeeping ? "bookmark" : "bookmark-outline"} 
                size={20} 
                color={isKeeping ? '#FFFFFF' : (hasMedia ? tMuted : theme.primary)} 
            />
            <Text style={[styles.actionLabel, { color: isKeeping ? '#FFFFFF' : (hasMedia ? tMuted : theme.primary) }]}>
                {currentPost.keeps || 0} Keep
            </Text>
            </TouchableOpacity>
        </View>
      )}
      
      {/* Bottom Sheet Comment Section */}
      <Modal 
        visible={isCommentsOpen} 
        transparent 
        animationType="slide"
        onRequestClose={handleToggleComments}
      >
        <View style={styles.sheetOverlay}>
          <TouchableOpacity 
            style={StyleSheet.absoluteFill} 
            activeOpacity={1} 
            onPress={handleToggleComments} 
          />
          <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={[styles.sheetContent, { backgroundColor: theme.background, borderColor: theme.border }]}
          >
            <View style={styles.sheetHandle} />
            
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>TRANSMISSION FEEDBACK</Text>
              <TouchableOpacity onPress={handleToggleComments}>
                  <MaterialCommunityIcons name="close-circle" size={24} color={theme.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.commentsScroll} contentContainerStyle={{ paddingBottom: 20 }}>
              {commentsList.length === 0 ? (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                      <MaterialCommunityIcons name="comment-off-outline" size={40} color={theme.textMuted} />
                      <Text style={{ color: theme.textMuted, marginTop: 10 }}>No feedback received yet.</Text>
                  </View>
              ) : (
                  commentsList.map(c => (
                    <View key={c.id} style={styles.commentRow}>
                      <Image source={{ uri: c.avatar || DEFAULT_AVATAR }} style={styles.commentAvatar} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.commentHeader}>
                          <Text style={[styles.commentUser, { color: theme.text }]}>{c.username}</Text>
                          <Text style={[styles.commentTime, { color: theme.textMuted }]}>{formatTimeAgo(c.createdAt)}</Text>
                        </View>
                        <Text style={[styles.commentBody, { color: theme.text }]}>{c.content}</Text>
                      </View>
                    </View>
                  ))
              )}
            </ScrollView>
            
            <View style={[styles.commentInputWrapper, { borderTopColor: theme.border, backgroundColor: theme.background, paddingBottom: Platform.OS === 'ios' ? insets.bottom + 10 : 20 }]}>
                <Image source={{ uri: authUser?.avatar || DEFAULT_AVATAR }} style={styles.inputAvatar} />
                <TextInput
                  style={[styles.commentInput, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
                  placeholder="Write a response..."
                  placeholderTextColor={theme.textMuted}
                  value={commentText}
                  onChangeText={setCommentText}
                  multiline
                />
                <TouchableOpacity 
                    onPress={handleAddComment} 
                    disabled={!commentText.trim()} 
                    style={[styles.sendButton, { backgroundColor: commentText.trim() ? theme.primary : theme.textMuted + '20' }]}
                >
                  <MaterialCommunityIcons name="send" size={18} color={commentText.trim() ? "#fff" : theme.textMuted} />
                </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* User Profile Modal / Identity Card */}
      <Modal
        visible={showProfileModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowProfileModal(false)}
      >
        <View style={styles.profileOverlay}>
            <TouchableOpacity 
                style={StyleSheet.absoluteFill} 
                activeOpacity={1} 
                onPress={() => setShowProfileModal(false)} 
            />
            
            {selectedUserProfile && (
                <View style={[
                    styles.idCard, 
                    { 
                        backgroundColor: theme.card, 
                        borderColor: selectedUserProfile.hideRank ? '#4a7582' : getRankInfo(selectedUserProfile.rank).color,
                        shadowColor: selectedUserProfile.hideRank ? '#4a7582' : getRankInfo(selectedUserProfile.rank).color,
                        elevation: 15,
                    }
                ]}>
                    {/* TOP HEADER - SIMPLIFIED */}
                    <View style={[styles.idHeader, { borderBottomColor: theme.border }]}>
                        <Text style={[styles.idHeaderText, { color: theme.text }]}>REPUBLIC ID</Text>
                        <View style={[styles.idStatusDot, { backgroundColor: selectedUserProfile.hideRank ? '#4a7582' : getRankInfo(selectedUserProfile.rank).color }]} />
                    </View>

                    <View style={styles.idContent}>
                        {/* COMPACT FULL PIC */}
                        <Image source={{ uri: selectedUserProfile.avatar || DEFAULT_AVATAR }} style={styles.idFullPic} />

                        {/* CENTERED INFO */}
                        <View style={styles.idInfoSection}>
                            <Text style={[styles.idName, { color: theme.text, textAlign: 'center' }]}>{selectedUserProfile.name.toUpperCase()}</Text>
                            
                            {/* LEADERSHIP POSITION - CENTERED */}
                            {selectedUserProfile.titles && selectedUserProfile.titles.length > 0 && (
                                <View style={styles.idTitleRow}>
                                    {!selectedUserProfile.hideRank && <MaterialCommunityIcons name="shield-star" size={14} color={getRankInfo(selectedUserProfile.rank).color} />}
                                    <Text style={[styles.idTitleText, { color: theme.primary, textAlign: 'center' }]}>
                                        {selectedUserProfile.hideRank ? 'OFFICIAL CITIZEN' : selectedUserProfile.titles[0].toUpperCase()}
                                    </Text>
                                </View>
                            )}
                        </View>
                    </View>

                    {/* COMPACT FOOTER */}
                    <View style={[styles.idFooter, { borderTopColor: theme.border }]}>
                        <View style={[styles.idFooterSection, { alignItems: 'center' }]}>
                            <Text style={[styles.idDataLabel, { color: theme.textMuted, textAlign: 'center' }]}>HOME:</Text>
                            <Text style={[styles.idFooterValue, { color: theme.text, textAlign: 'center' }]} numberOfLines={1}>{selectedUserProfile.homeString.toUpperCase()}</Text>
                        </View>
                        
                        <View style={[styles.idFooterSection, { marginTop: 10, alignItems: 'center' }]}>
                            <Text style={[styles.idDataLabel, { color: theme.textMuted, textAlign: 'center' }]}>IDENTITY BIO:</Text>
                            <Text style={[styles.idFooterValue, { color: theme.text, fontSize: 12, fontWeight: '500', textAlign: 'center' }]} numberOfLines={2}>
                                {selectedUserProfile.bio || "No bio data recorded."}
                            </Text>
                        </View>
                    </View>
                </View>
            )}
        </View>
      </Modal>

      {/* Keep Logic Modals */}
      <Modal visible={showKeepModal} transparent animationType="slide">
          <View style={{flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end'}}>
             <View style={{backgroundColor: theme.background, padding: 20, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: '80%'}}>
                 <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                     <Text style={{color: theme.text, fontSize: 20, fontWeight: 'bold'}}>Curate to Floor</Text>
                     <TouchableOpacity onPress={() => {
                         setShowKeepModal(false);
                         setSelectedStructForKeep(null);
                     }}>
                         <MaterialCommunityIcons name="close-circle" size={28} color={theme.textMuted} />
                     </TouchableOpacity>
                 </View>

                 {!selectedStructForKeep ? (
                     <ScrollView style={{ maxHeight: 400 }}>
                         <Text style={{ color: theme.textMuted, marginBottom: 15 }}>Select a structure to house this post.</Text>
                         {ownedStructures.length === 0 ? (
                             <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 20 }}>No structures owned.</Text>
                         ) : (
                             ownedStructures.map((struct) => (
                                 <TouchableOpacity 
                                     key={struct.id} 
                                     style={{ padding: 15, backgroundColor: theme.card, borderRadius: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center' }}
                                     onPress={() => setSelectedStructForKeep(struct)}
                                 >
                                     <MaterialCommunityIcons name="office-building" size={24} color={theme.primary} style={{ marginRight: 15 }} />
                                     <View>
                                         <Text style={{ color: theme.text, fontWeight: 'bold' }}>{struct.name || 'Unnamed Block'}</Text>
                                         <Text style={{ color: theme.textMuted, fontSize: 12 }}>{struct.floors} Floors Available</Text>
                                     </View>
                                 </TouchableOpacity>
                             ))
                         )}
                     </ScrollView>
                 ) : (
                     <ScrollView style={{ maxHeight: 400 }}>
                         <TouchableOpacity onPress={() => setSelectedStructForKeep(null)} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 15 }}>
                             <MaterialCommunityIcons name="arrow-left" size={20} color={theme.primary} />
                             <Text style={{ color: theme.primary, fontWeight: 'bold', marginLeft: 8 }}>Back to Structures</Text>
                         </TouchableOpacity>
                         
                         <Text style={{ color: theme.text, fontWeight: 'bold', marginBottom: 15 }}>{selectedStructForKeep.name} - Select Floor</Text>
                         
                         {Array.from({ length: selectedStructForKeep.floors || 1 }).map((_, idx) => {
                             const floorNum = idx + 1;
                             return (
                                 <TouchableOpacity 
                                     key={floorNum} 
                                     style={{ padding: 15, backgroundColor: theme.card, borderRadius: 12, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                                     onPress={async () => {
                                         // Keep the post on this floor
                                         try {
                                             import('expo-haptics').then(Haptics => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
                                             
                                             const floorRef = doc(db, `structures/${selectedStructForKeep.id}/floors/${floorNum}/keeps`, currentPost.id);
                                             await setDoc(floorRef, { ...currentPost, keptAt: Date.now() });

                                             await updateDoc(doc(db, 'posts', currentPost.id), {
                                                 keeps: (currentPost.keeps || 0) + 1
                                             });

                                             setIsKeeping(true);
                                             setShowKeepModal(false);
                                             setSelectedStructForKeep(null);
                                             Alert.alert('Kept', `Added to Floor ${floorNum}`);
                                         } catch (e) {
                                             console.error(e);
                                         }
                                     }}
                                 >
                                     <Text style={{ color: theme.text, fontWeight: 'bold' }}>Floor {floorNum}</Text>
                                     <MaterialCommunityIcons name="plus-circle" size={24} color={theme.primary} />
                                 </TouchableOpacity>
                             );
                         })}
                     </ScrollView>
                 )}
             </View>
          </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { 
    borderRadius: 24, 
    padding: 20, 
    marginVertical: 10, 
    marginHorizontal: 16, 
    shadowOffset: { width: 0, height: 8 }, 
    shadowOpacity: 0.1, 
    shadowRadius: 16, 
    elevation: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  avatarWrapper: {
    padding: 2,
    borderRadius: 22,
    backgroundColor: 'rgba(150,150,150,0.1)',
    marginRight: 12
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  headerText: { flex: 1, justifyContent: 'center' },
  username: { fontWeight: '800', fontSize: 16, letterSpacing: -0.3, marginBottom: 2 },
  time: { fontSize: 12, fontWeight: '600', opacity: 0.8 },
  body: { marginBottom: 16, minHeight: 40 },
  content: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0.2 },
  postImage: { width: '100%', height: 280, borderRadius: 16, marginTop: 4 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16 },
  footerMedia: { borderTopWidth: 0, paddingTop: 6 },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  keepButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  glassButton: { backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)' },
  actionLabel: { fontSize: 13, fontWeight: '700', letterSpacing: 0.3 },
  textShadow: { textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  
  // Poll Styles
  pollContainer: { gap: 10, marginTop: 5 },
  pollOption: { height: 44, borderRadius: 12, borderWidth: 1, justifyContent: 'center', paddingHorizontal: 15, position: 'relative', overflow: 'hidden' },
  pollProgress: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  pollText: { fontSize: 14, fontWeight: '700', zIndex: 1 },
  pollPercentage: { position: 'absolute', right: 15, fontSize: 12, fontWeight: '800', zIndex: 1 },
  pollTotal: { fontSize: 11, fontWeight: '600', marginTop: 5, opacity: 0.6 },
  scopeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  scopeBadgeText: { fontSize: 9, fontWeight: '800', letterSpacing: 0.2 },
  rankDot: { width: 6, height: 6, borderRadius: 3 },
  
  // Smart Identity Card Styles
  profileOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  idCard: { 
      width: '88%', 
      borderRadius: 32, 
      borderWidth: 1.5, 
      padding: 0, 
      overflow: 'hidden',
  },
  idHeader: { paddingVertical: 18, paddingHorizontal: 25, borderBottomWidth: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  idHeaderText: { fontSize: 14, fontWeight: '900', letterSpacing: 8 },
  idStatusDot: { width: 14, height: 14, borderRadius: 7 },
  idContent: { padding: 25, alignItems: 'center' },
  idFullPic: { width: '100%', height: 260, borderRadius: 20, marginBottom: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  idInfoSection: { width: '100%', alignItems: 'center' },
  idName: { fontSize: 26, fontWeight: '900', marginBottom: 8, letterSpacing: -1 },
  idTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 12 },
  idTitleText: { fontSize: 14, fontWeight: '900', letterSpacing: 1.5 },
  idFooter: { padding: 25, borderTopWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)' },
  idFooterSection: { gap: 4, alignItems: 'center' },
  idFooterValue: { fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  idDataLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 2, marginBottom: 4, opacity: 0.6 },
  idHoldText: { fontSize: 10, fontWeight: '900', marginTop: 15, textAlign: 'center', letterSpacing: 1 },
  idWatermark: { position: 'absolute', right: -20, bottom: -20, zIndex: -1 },
  
  // Bottom Sheet Comments
  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheetContent: { borderTopLeftRadius: 32, borderTopRightRadius: 32, height: '80%', padding: 20, borderWidth: 1, borderBottomWidth: 0 },
  sheetHandle: { width: 40, height: 4, backgroundColor: 'rgba(150,150,150,0.3)', borderRadius: 2, alignSelf: 'center', marginBottom: 15 },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  sheetTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 2 },
  commentsScroll: { flex: 1 },
  commentRow: { flexDirection: 'row', marginBottom: 20, gap: 12 },
  commentAvatar: { width: 36, height: 36, borderRadius: 18 },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  commentUser: { fontSize: 14, fontWeight: '800' },
  commentTime: { fontSize: 11, fontWeight: '500' },
  commentBody: { fontSize: 15, lineHeight: 22 },
  commentInputWrapper: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 15, paddingBottom: 30 },
  inputAvatar: { width: 36, height: 36, borderRadius: 18 },
  commentInput: { flex: 1, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, borderWidth: 1, maxHeight: 100 },
  sendButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }
});

function PostVideoPlayer({ 
    uri, 
    isBackground, 
    shouldPlay,
    showControls: externalShowControls 
}: { 
    uri: string, 
    isBackground?: boolean,
    shouldPlay: boolean,
    showControls?: boolean
}) {
  const player = useVideoPlayer(uri, player => {
    player.loop = true;
  });

  useEffect(() => {
    if (shouldPlay) {
      player.play();
    } else {
      player.pause();
    }
  }, [player, shouldPlay]);

  return (
    <View style={StyleSheet.absoluteFillObject}>
      <VideoView 
        style={isBackground ? StyleSheet.absoluteFillObject : styles.postImage} 
        player={player} 
        nativeControls={externalShowControls}
        allowsFullscreen={externalShowControls} 
        allowsPictureInPicture={externalShowControls} 
        contentFit="cover" 
      />
    </View>
  );
}
