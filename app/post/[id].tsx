import { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const DEFAULT_AVATAR = Image.resolveAssetSource(require('@/assets/images/android-icon-monochrome.png')).uri;
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, collection, addDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { PostCard } from '@/components/PostCard';
import { formatTimeAgo } from '@/lib/utils';

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams();
  const { theme } = useTheme();
  const { user: authUser } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [post, setPost] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [commentText, setCommentText] = useState('');
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!id) return;
    
    let unsubPost = () => {};
    let unsubComments = () => {};

    // Listen to post
    const postRef = doc(db, 'posts', id as string);
    unsubPost = onSnapshot(postRef, (snapshot: any) => {
      if (snapshot.exists()) {
        setPost({ ...snapshot.data(), id: snapshot.id });
      }
      setLoading(false);
    });

    // Listen to comments
    const commentsRef = collection(db, 'comments');
    unsubComments = onSnapshot(commentsRef, (snapshot: any) => {
      const allComments = snapshot.docs.map((d: any) => ({ ...d.data(), id: d.id }));
      setComments(allComments.filter((c: any) => c.postId === id));
    });

    return () => {
      unsubPost();
      unsubComments();
    };
  }, [id]);

  const handleAddComment = async () => {
    if (!commentText.trim() || !post) return;
    
    const newComment = {
      postId: id,
      userId: authUser?.id || 'anonymous',
      username: authUser?.username || 'Citizen',
      avatar: authUser?.avatar || DEFAULT_AVATAR,
      content: commentText.trim(),
      createdAt: Date.now()
    };

    setCommentText('');

    // Add comment to comments collection
    await addDoc(collection(db, 'comments'), newComment);
    
    // Update post comments count
    await updateDoc(doc(db, 'posts', id as string), {
      comments: (post.comments || 0) + 1
    });
  };

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (!post) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <Text style={{ color: theme.text }}>Post not found.</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20 }}>
          <Text style={{ color: theme.primary }}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const renderComment = ({ item }: { item: any }) => (
    <View style={[styles.commentContainer, { borderBottomColor: theme.border }]}>
      <View style={styles.commentHeader}>
        <Text style={[styles.commentUsername, { color: theme.text }]}>{item.username}</Text>
        <Text style={[styles.commentTime, { color: theme.textMuted }]}>{formatTimeAgo(item.createdAt)}</Text>
      </View>
      <Text style={[styles.commentContent, { color: theme.text }]}>{item.content}</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView 
      style={[styles.container, { backgroundColor: theme.background }]} 
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={24} color={theme.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Post</Text>
      </View>
      
      <FlatList
        style={{ flex: 1 }}
        data={comments}
        keyExtractor={(item) => item.id}
        renderItem={renderComment}
        ListHeaderComponent={<PostCard post={post} onCommentPress={() => inputRef.current?.focus()} />}
        contentContainerStyle={{ paddingBottom: 20 }}
      />

      <View style={[styles.inputContainer, { borderTopColor: theme.border, backgroundColor: theme.card, paddingBottom: 12 }]}>
        <TextInput
          ref={inputRef}
          style={[styles.input, { color: theme.text, backgroundColor: theme.background }]}
          placeholder="Write a comment..."
          placeholderTextColor={theme.textMuted}
          value={commentText}
          onChangeText={setCommentText}
          multiline
        />
        <TouchableOpacity 
          style={[styles.sendButton, { backgroundColor: commentText.trim() ? theme.primary : theme.border }]} 
          onPress={handleAddComment}
          disabled={!commentText.trim()}
        >
          <MaterialCommunityIcons name="send" size={20} color="#fff" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
  },
  backButton: {
    marginRight: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  commentContainer: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  commentUsername: {
    fontWeight: 'bold',
    marginRight: 8,
  },
  commentTime: {
    fontSize: 12,
  },
  commentContent: {
    fontSize: 15,
    lineHeight: 20,
  },
  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    alignItems: 'flex-end',
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    marginRight: 12,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
  }
});
