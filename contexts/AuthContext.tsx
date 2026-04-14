import React, { createContext, useContext, useState, useEffect } from 'react';
import { Image } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db, auth } from '@/lib/firebase';
import { 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword, 
    onAuthStateChanged,
    signOut as firebaseSignOut,
    GoogleAuthProvider,
    signInWithCredential
} from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { registerForPushNotificationsAsync } from '@/lib/notifications';

export type User = {
    id: string;
    email: string;
    username: string;
    avatar: string;
    homeStructureId?: string;
    homeFloorId?: number;
    homeVillageId?: string;
    rank?: number;
};

type AuthContextType = {
    user: User | null;
    isLoading: boolean;
    isAuthenticated: boolean;
    signIn: (email: string, password: string) => Promise<void>;
    signUp: (email: string, username: string, password: string) => Promise<void>;
    signInWithGoogle: (idToken: string) => Promise<void>;
    signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const AUTH_STORAGE_KEY = '@re_public_auth_session';
const DEFAULT_AVATAR = Image.resolveAssetSource(require('@/assets/images/android-icon-monochrome.png')).uri;

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        let unsubUserDoc: (() => void) | undefined;

        const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
            if (firebaseUser) {
                // Subscribe to profile live
                unsubUserDoc = onSnapshot(doc(db, 'users', firebaseUser.uid), (userDoc) => {
                    if (userDoc.exists()) {
                        const userData = userDoc.data();
                        setUser({
                            id: firebaseUser.uid,
                            email: firebaseUser.email || '',
                            username: userData.name || 'Citizen',
                            avatar: userData.avatar || DEFAULT_AVATAR,
                            homeStructureId: userData.homeStructureId,
                            homeFloorId: userData.homeFloorId,
                            homeVillageId: userData.homeVillageId,
                            rank: userData.rank || 8
                        });
                    } else {
                        // Fallback
                        setUser({
                            id: firebaseUser.uid,
                            email: firebaseUser.email || '',
                            username: 'Citizen',
                            avatar: DEFAULT_AVATAR
                        });
                    }
                    setIsLoading(false);
                });
            } else {
                if (unsubUserDoc) unsubUserDoc();
                setUser(null);
                setIsLoading(false);
            }
        });

        return () => {
            unsubscribe();
            if (unsubUserDoc) unsubUserDoc();
        };
    }, []);

    // Push Notification Registration
    useEffect(() => {
        if (user && user.id) {
            registerForPushNotificationsAsync().then(token => {
                if (token) {
                    updateDoc(doc(db, 'users', user.id), { pushToken: token }).catch(err => {
                        console.error("Failed to save push token:", err);
                    });
                }
            });
        }
    }, [user?.id]);

    const signIn = async (email: string, password: string) => {
        try {
            await signInWithEmailAndPassword(auth, email, password);
        } catch (error: any) {
            throw new Error('Login error. Please check your email and password.');
        }
    };

    const signInWithGoogle = async (idToken: string) => {
        try {
            const credential = GoogleAuthProvider.credential(idToken);
            const userCredential = await signInWithCredential(auth, credential);
            const firebaseUser = userCredential.user;

            // Check if profile exists, if not initialize it
            const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
            if (!userDoc.exists()) {
                await setDoc(doc(db, 'users', firebaseUser.uid), {
                    id: firebaseUser.uid,
                    name: firebaseUser.displayName || 'Citizen',
                    bio: 'A new member.',
                    avatar: firebaseUser.photoURL || DEFAULT_AVATAR,
                    credits: 0,
                    reputation: 0,
                    badges: [],
                    keeps: [],
                    createdAt: Date.now()
                });
            }
        } catch (error: any) {
            throw new Error('Google Login error. Please try again.');
        }
    };

    const signUp = async (email: string, username: string, password: string) => {
        try {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const firebaseUser = userCredential.user;

            // Derive a stable @handle from the submitted username (spaces stripped, lowercased)
            const handle = `@${username.replace(/\s+/g, '').toLowerCase()}`;

            // Initialize profile — handle is set from the username submitted at sign-up
            await setDoc(doc(db, 'users', firebaseUser.uid), {
                id: firebaseUser.uid,
                name: username,
                username,        // raw submitted username preserved for future handle derivation
                handle,          // @handle derived from username — available immediately
                bio: 'A new member.',
                avatar: DEFAULT_AVATAR,
                credits: 0,
                reputation: 0,
                badges: [],
                keeps: [],
                createdAt: Date.now()
            });
        } catch (error: any) {
            throw new Error('Sign up error. This email might already be used.');
        }
    };

    const signOut = async () => {
        await firebaseSignOut(auth);
    };

    return (
        <AuthContext.Provider value={{ 
            user, 
            isLoading, 
            isAuthenticated: !!user, 
            signIn, 
            signUp, 
            signInWithGoogle,
            signOut 
        }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
