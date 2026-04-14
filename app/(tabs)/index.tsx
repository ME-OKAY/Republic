import { useEffect, useState, useCallback, useRef } from 'react';
import { View, FlatList, StyleSheet, ActivityIndicator, RefreshControl, Text, Platform, ToastAndroid, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PostCard } from '@/components/PostCard';
import { db } from '@/lib/firebase';
import { collection, getDocs, query, orderBy, limit, startAfter, QueryDocumentSnapshot, where } from 'firebase/firestore';
import { useTheme } from '@/contexts/ThemeContext';
import { useLocation } from '@/contexts/LocationContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';
import { formatLocation } from '@/lib/utils';

const PAGE_SIZE = 15;

export default function ExploreScreen() {
  const [posts, setPosts] = useState<any[]>([]);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const { theme } = useTheme();
  const { scoutPath, scoutLocation, scoutLevel } = useLocation();
  const insets = useSafeAreaInsets();
  const [filterType, setFilterType] = useState<'global' | 'local'>('global');
  const flatListRef = useRef<FlatList>(null);

  const showToast = (msg: string) => {
    if (Platform.OS === 'android') {
      ToastAndroid.show(msg, ToastAndroid.SHORT);
    } else {
      Alert.alert('', msg);
    }
  };

  const fetchPosts = useCallback(async (isRefresh = false) => {
    if (isLoading && !isRefreshing) return;
    
    setIsLoading(true);
    const postsRef = collection(db, 'posts');
    
    // Determine the scope filter
    const currentScopeId = scoutPath[scoutPath.length - 1]?.id || 'global';
    
    let q;
    if (filterType === 'local' && currentScopeId !== 'global') {
        // Removed orderBy('createdAt', 'desc') to bypass the missing Firebase Composite Index crash.
        q = query(
            postsRef, 
            where('geospatialScope.id', '==', currentScopeId),
            limit(PAGE_SIZE)
        );
        if (!isRefresh && lastVisible) {
            q = query(q, startAfter(lastVisible));
        }
    } else {
        q = query(postsRef, orderBy('createdAt', 'desc'), limit(PAGE_SIZE));
        if (!isRefresh && lastVisible) {
            q = query(postsRef, orderBy('createdAt', 'desc'), startAfter(lastVisible), limit(PAGE_SIZE));
        }
    }

    try {
      const snapshot = await getDocs(q);
      let docs = snapshot.docs.map(d => ({ ...d.data(), id: d.id }));
      
      // Sort manually on the client-side to prevent composite index crashes
      if (filterType === 'local') {
          docs.sort((a: any, b: any) => {
              const dateA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : new Date(a.createdAt || 0).getTime();
              const dateB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : new Date(b.createdAt || 0).getTime();
              return dateB - dateA;
          });
      }

      // Strict windowing: Replace previous posts with the new ones as requested
      // We keep exactly current 15 (next page)
      if (docs.length > 0) {
          setPosts(docs);
          setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
          // Batching UX: Inform user and scroll to top for the new set
          if (!isRefresh) {
              flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
          }
      } else if (!isRefresh) {
          // No more posts found at the end
          setLastVisible(null);
      }
    } catch (error) {
      console.error("Error fetching posts:", error);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [lastVisible, isLoading, isRefreshing]);

  useEffect(() => {
    fetchPosts(true);
  }, [filterType, scoutPath]);

  const onRefresh = () => {
    setIsRefreshing(true);
    setLastVisible(null);
    fetchPosts(true);
  };

  const ListFooter = () => {
      if (!lastVisible) return (
          <View style={styles.footer}>
              <Text style={{ color: theme.textMuted }}>--- END OF TRANSMISSIONS ---</Text>
          </View>
      );
      if (isLoading) return (
          <View style={styles.footer}>
              <ActivityIndicator color={theme.primary} />
              <Text style={{ color: theme.primary, marginTop: 10 }}>Fetching Next 15...</Text>
          </View>
      );
      return null;
  };

  const [viewableItems, setViewableItems] = useState<string[]>([]);

  const onViewableItemsChanged = useCallback(({ viewableItems: items }: any) => {
    setViewableItems(items.map((i: any) => i.key));
  }, []);

  const viewabilityConfig = {
    itemVisiblePercentThreshold: 50, // Item is "active" if 50% visible
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      {/* FILTER BAR */}
      <View style={[styles.filterBar, { backgroundColor: theme.background, borderBottomColor: theme.border }]}>
          <TouchableOpacity 
            style={[styles.filterItem, filterType === 'global' && { borderBottomColor: theme.primary, borderBottomWidth: 3 }]}
            onPress={() => {
                setFilterType('global');
                setLastVisible(null);
                showToast('Switched to Global feed');
            }}
          >
              <Text style={[styles.filterText, { color: filterType === 'global' ? theme.text : theme.textMuted }]}>GLOBAL</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.filterItem, filterType === 'local' && { borderBottomColor: theme.primary, borderBottomWidth: 3 }]}
            onPress={() => {
                setFilterType('local');
                setLastVisible(null);
                showToast('Switched to your current location');
            }}
          >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <MaterialCommunityIcons name="map-marker-radius" size={16} color={filterType === 'local' ? theme.primary : theme.textMuted} />
                  <Text style={[styles.filterText, { color: filterType === 'local' ? theme.text : theme.textMuted }]}>
                      {scoutPath.length > 0 
                        ? formatLocation(scoutPath[scoutPath.length-1].label)
                        : 'CURRENT LOCATION'}
                  </Text>
              </View>
          </TouchableOpacity>
      </View>

      <FlatList
        ref={flatListRef}
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <PostCard 
            post={item} 
            isActive={viewableItems.includes(item.id)}
            showComments={activeCommentId === item.id}
            onToggleComments={() => setActiveCommentId(activeCommentId === item.id ? null : item.id)}
          />
        )}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={theme.primary} />
        }
        onEndReached={() => {
            if (lastVisible && !isLoading) {
                fetchPosts(false);
            }
        }}
        onEndReachedThreshold={0.5}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        ListFooterComponent={ListFooter}
        contentContainerStyle={{ paddingVertical: 20, paddingBottom: 100 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  footer: {
      padding: 60,
      alignItems: 'center',
      justifyContent: 'center',
  },
  loadMoreBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      margin: 20,
      padding: 15,
      borderRadius: 12,
  },
  loadMoreText: {
      fontWeight: '900',
      fontSize: 14,
      letterSpacing: 2,
  },
  filterBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      borderBottomWidth: StyleSheet.hairlineWidth,
      paddingTop: 10,
  },
  filterItem: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 12,
  },
  filterText: {
      fontSize: 11,
      fontWeight: '900',
      letterSpacing: 1,
  }
});
