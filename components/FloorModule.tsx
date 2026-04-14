import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, FlatList, Image, KeyboardAvoidingView, Platform, ScrollView, Alert, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, addDoc, doc, updateDoc, setDoc, query, orderBy, where, getDoc, increment, arrayUnion, arrayRemove, deleteDoc, writeBatch, getDocs } from 'firebase/firestore';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { IconSymbol } from './ui/icon-symbol';
import { PostCard } from './PostCard';
import * as ImagePicker from 'expo-image-picker';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { sendPushNotification } from '@/lib/notifications';

const DEFAULT_AVATAR = Image.resolveAssetSource(require('@/assets/images/android-icon-monochrome.png')).uri;

interface FloorModuleProps {
    structureId: string;
    floorNumber: number;
    onClose: () => void;
}

export function FloorModule({ structureId, floorNumber, onClose }: FloorModuleProps) {
    const { theme } = useTheme();
    const { user: authUser } = useAuth();
    const insets = useSafeAreaInsets();
    const [messages, setMessages] = useState<any[]>([]);
    const [inputText, setInputText] = useState('');
    const [activeTab, setActiveTab] = useState<'room' | 'store' | 'controls'>('room');
    const [keptPosts, setKeptPosts] = useState<any[]>([]);
    const [floorOwnerId, setFloorOwnerId] = useState<string>('');
    const [floorName, setFloorName] = useState<string>('');
    const [editFloorName, setEditFloorName] = useState<string>('');
    const [tenants, setTenants] = useState<any[]>([]);
    const [floorDocId, setFloorDocId] = useState<string | null>(null);
    const [leaseStatus, setLeaseStatus] = useState<'available' | 'unavailable'>('unavailable');
    const [activeOccupants, setActiveOccupants] = useState<string[]>([]);
    const [maxCapacity, setMaxCapacity] = useState<number>(200);
    const [isPrivate, setIsPrivate] = useState<boolean>(false);
    const [residents, setResidents] = useState<any[]>([]); 
    
    const [showCapModal, setShowCapModal] = useState(false);
    const [capInput, setCapInput] = useState('');
    
    // Direct Rental State
    const [renter, setRenter] = useState<any | null>(null);
    const [showRentModal, setShowRentModal] = useState(false);
    const [rentHandle, setRentHandle] = useState('');
    const [rentDuration, setRentDuration] = useState<number>(24); // Hours
    const [isSearchingRenter, setIsSearchingRenter] = useState(false);
    
    // Shared Home State
    const [isOwnerHome, setIsOwnerHome] = useState(false);
    const [homemates, setHomemates] = useState<any[]>([]); // {id, handle, name}
    const [showHomeModal, setShowHomeModal] = useState(false);
    const [homeHandle, setHomeHandle] = useState('');
    const [isSearchingHomemate, setIsSearchingHomemate] = useState(false);
    
    // Exhibit UI State
    const [showExhibitModal, setShowExhibitModal] = useState(false);
    const [exhibitType, setExhibitType] = useState<'text' | 'image'>('text');
    const [exhibitText, setExhibitText] = useState('');
    const [exhibitImage, setExhibitImage] = useState<string | null>(null);
    const [isUploadingExhibit, setIsUploadingExhibit] = useState(false);

    // Proximity Interlink State
    const [occupantProfiles, setOccupantProfiles] = useState<any[]>([]);
    const [showInterlinkModal, setShowInterlinkModal] = useState(false);
    const [selectedPartner, setSelectedPartner] = useState<any | null>(null);
    const [interlinkMessages, setInterlinkMessages] = useState<any[]>([]);
    const [interlinkInput, setInterlinkInput] = useState('');
    const [activeInterlinks, setActiveInterlinks] = useState<any[]>([]);

    // Elite Branding State
    const [shopName, setShopName] = useState('');
    const [shopDescription, setShopDescription] = useState('');
    const [shopCategory, setShopCategory] = useState('General');
    const [shopBanner, setShopBanner] = useState<string | null>(null);
    const [shopTheme, setShopTheme] = useState<'Light' | 'Dark' | 'Glass'>('Dark');
    const [isStoreOpen, setIsStoreOpen] = useState(true);
    
    const [isEditingBranding, setIsEditingBranding] = useState(false);
    const [isUploadingBanner, setIsUploadingBanner] = useState(false);
    const [editName, setEditName] = useState('');
    const [editDesc, setEditDesc] = useState('');
    const [editTheme, setEditTheme] = useState<'Light' | 'Dark' | 'Glass'>('Dark');

    const isResident = authUser && residents.some(r => r.id === authUser.id && r.status === 'approved');
    const isRenter = authUser && renter && renter.id === authUser.id;
    const isHomemate = authUser && homemates.some(h => h.id === authUser.id);
    const isAuthorized = authUser && (authUser.id === floorOwnerId || tenants.some(t => t.id === authUser.id) || isResident || isRenter || isHomemate);
    const isHost = (residents.length > 0 && residents.find(r => r.status === 'approved')?.id === authUser?.id) || (authUser?.id === floorOwnerId) || isRenter || isHomemate;
    const hasRequested = authUser && residents.some(r => r.id === authUser.id && r.status === 'pending');

    // Telemetry Sync
    const hasLoggedRef = useRef(false);
    useEffect(() => {
        if (!structureId || !authUser || !floorOwnerId) return;
        if (hasLoggedRef.current) return;
        
        // Identity Activation: First-visit handle generation
        const checkIdentity = async () => {
            const userDoc = await getDoc(doc(db, 'users', authUser.id));
            if (userDoc.exists() && !userDoc.data().handle) {
                const nameBase = userDoc.data().name || 'Citizen';
                const uniqueHandle = `@${nameBase.toLowerCase().replace(/\s+/g, '')}${Math.floor(1000 + Math.random() * 9000)}`;
                await updateDoc(doc(db, 'users', authUser.id), { handle: uniqueHandle });
                console.log("Identity Activated:", uniqueHandle);
            }
        };
        checkIdentity();

        if (authUser.id !== floorOwnerId) {
            const structRef = doc(db, 'structures', structureId);
            updateDoc(structRef, {
                totalVisits: increment(1),
                uniqueVisitors: arrayUnion(authUser.id)
            }).catch(err => console.error("Telemetry error:", err));
        }
        hasLoggedRef.current = true;
    }, [structureId, authUser?.id, floorOwnerId]);

    // Occupancy Enforcement
    useEffect(() => {
        if (!floorDocId || !authUser) return;
        
        // 1. Private Lockdown Enforcement
        if (isPrivate && !isAuthorized) {
            Alert.alert("Private Holding", "This floor is under a Private Lockdown protocol. Access denied.");
            onClose();
            return;
        }

        // 2. Occupancy Enforcement
        if (activeOccupants.length >= maxCapacity && !isAuthorized) {
            const msg = `Maximum occupancy of ${maxCapacity} reached. This layer is currently at peak capacity.`;
            Alert.alert("At Capacity", msg);
            onClose();
            return;
        }
        const fRef = doc(db, `structures/${structureId}/floors`, floorDocId);
        updateDoc(fRef, { activeOccupants: arrayUnion(authUser.id) }).catch(() => {});

        // 3. Notify Owner/Renter of Visit
        const targetUserId = renter?.id || floorOwnerId;
        if (targetUserId && targetUserId !== authUser.id) {
            getDoc(doc(db, 'users', targetUserId)).then(uDoc => {
                if (uDoc.exists()) {
                    const token = uDoc.data().pushToken;
                    if (token) {
                        sendPushNotification(
                            token,
                            "Layer Alert",
                            `${authUser.username || 'A citizen'} has entered your layer: ${floorName || 'Floor ' + floorNumber}`,
                            { floorId: floorDocId, structureId }
                        );
                    }
                }
            });
        }

        return () => {
            updateDoc(fRef, { activeOccupants: arrayRemove(authUser.id) }).catch(() => {});
        };
    }, [floorDocId, authUser?.id, structureId, isAuthorized, isPrivate]); // Removed activeOccupants.length to prevent multi-firing

    // Firestore Sync
    useEffect(() => {
        const floorPath = `structures/${structureId}/floors/${floorNumber}/messages`;
        const q = query(collection(db, floorPath), orderBy('timestamp', 'asc'));
        
        const unsub = onSnapshot(q, (snap) => {
            const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
            const msgs = snap.docs.map((d) => ({ ...d.data(), id: d.id })).filter((m: any) => m.timestamp > oneDayAgo);
            setMessages(msgs);
        });

        const pisoQuery = query(collection(db, `structures/${structureId}/floors`), where('floorNumber', '==', floorNumber));
        const unsubFloor = onSnapshot(pisoQuery, (snap) => {
            if (!snap.empty) {
                const docSnap = snap.docs[0];
                setFloorDocId(docSnap.id);
                const data = docSnap.data();
                setFloorName(data.customName || '');
                setEditFloorName(data.customName || '');
                setFloorOwnerId(data.ownerId || '');
                setTenants(data.tenants || []);
                setLeaseStatus(data.leaseStatus || 'unavailable');
                setActiveOccupants(data.activeOccupants || []);
                setMaxCapacity(data.maxCapacity || 200);
                setIsPrivate(data.isPrivate || false);
                setResidents(data.residents || []);
                setRenter(data.renter || null);
                setHomemates(data.homemates || []);
                setShopName(data.shopName || `STOREFRONT #${floorNumber}`);
                setShopDescription(data.shopDescription || 'A unique node in the Tower Network.');
                setShopBanner(data.shopBanner || null);
                setShopTheme(data.shopTheme || 'Dark');
                setIsStoreOpen(data.isStoreOpen !== false);

                // Verification of Home status (Is this the owner's primary home?)
                if (data.ownerId && authUser && data.ownerId === authUser.id) {
                    getDoc(doc(db, 'users', authUser.id)).then(uDoc => {
                        if (uDoc.exists()) {
                            const uData = uDoc.data();
                            setIsOwnerHome(uData.homeStructureId === structureId && uData.homeFloorId === floorNumber);
                        }
                    });
                }
            }
        });

        const keepsQuery = query(collection(db, `structures/${structureId}/floors/${floorNumber}/keeps`), orderBy('timestamp', 'desc'));
        const unsubKeeps = onSnapshot(keepsQuery, (snap) => {
             const keepsList = snap.docs.map(d => ({ ...d.data(), id: d.id }));
             setKeptPosts(keepsList);
        });

        return () => {
            unsub();
            unsubFloor();
            unsubKeeps();
        };
    }, [structureId, floorNumber]);

    // Auto-Expiry Enforcement Protocol
    useEffect(() => {
        if (!floorDocId || !renter || !renter.expiresAt || renter.expiresAt === -1) return;
        
        const checkExpiry = async () => {
            if (Date.now() > renter.expiresAt) {
                console.log("Lease Expired. Purging tenant authority.");
                await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), {
                    renter: null,
                    leaseStatus: 'available'
                });
                Alert.alert('Lease Expired', 'The current rental agreement has reached its deadline. Access revoked.');
            }
        };
        checkExpiry();
    }, [floorDocId, renter, structureId]);

    // Occupant Profile Fetching
    useEffect(() => {
        if (activeOccupants.length === 0) {
            setOccupantProfiles([]);
            return;
        }

        const fetchProfiles = async () => {
            const profiles = await Promise.all(activeOccupants.map(async (uid) => {
                const uDoc = await getDoc(doc(db, 'users', uid));
                if (uDoc.exists()) {
                    const data = uDoc.data();
                    return { id: uid, username: data.username || data.name || 'Citizen', avatar: data.avatar || DEFAULT_AVATAR };
                }
                return null;
            }));
            setOccupantProfiles(profiles.filter(p => !!p));
        };
        fetchProfiles();
    }, [activeOccupants]);

    // Interlink Active Session Subscription
    useEffect(() => {
        if (!floorDocId || !authUser) return;
        const q = query(
            collection(db, `structures/${structureId}/floors/${floorDocId}/interlinks`),
            where('participants', 'array-contains', authUser.id)
        );
        const unsub = onSnapshot(q, snap => {
            setActiveInterlinks(snap.docs.map(d => ({ ...d.data(), id: d.id })));
        });
        return () => unsub();
    }, [floorDocId, authUser]);

    // Interlink Purge & Termination Sweeps
    useEffect(() => {
        if (activeInterlinks.length === 0 || activeOccupants.length === 0 || !floorDocId) return;
        
        activeInterlinks.forEach(async (link) => {
            const bothPresent = link.participants.every((uid: string) => activeOccupants.includes(uid));
            if (!bothPresent) {
                 // Terminate Data!
                 const linkRef = doc(db, `structures/${structureId}/floors/${floorDocId}/interlinks`, link.id);
                 const msgsRef = collection(db, `structures/${structureId}/floors/${floorDocId}/interlinks/${link.id}/messages`);
                 const msgsSnap = await getDocs(msgsRef);
                 const batch = writeBatch(db);
                 msgsSnap.docs.forEach(d => batch.delete(d.ref));
                 batch.delete(linkRef);
                 await batch.commit().catch(() => {});

                 if (showInterlinkModal && link.participants.includes(selectedPartner?.id)) {
                      setShowInterlinkModal(false);
                      setSelectedPartner(null);
                      setInterlinkMessages([]);
                      Alert.alert('Protocol Terminated', 'Interlink severed. A participant has departed the atmospheric layer.');
                 }
            }
        });
    }, [activeOccupants, activeInterlinks, showInterlinkModal, selectedPartner, floorDocId]);

    // Message List Subscription & Read Receipts
    useEffect(() => {
        if (!showInterlinkModal || !selectedPartner || !authUser || !floorDocId) return;

        const ids = [authUser.id, selectedPartner.id].sort();
        const interlinkId = `interlink_${ids[0]}_${ids[1]}`;
        const q = query(collection(db, `structures/${structureId}/floors/${floorDocId}/interlinks/${interlinkId}/messages`), orderBy('timestamp', 'asc'));
        
        const unsub = onSnapshot(q, (snap) => {
            const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
            const msgs = snap.docs.map(d => ({ ...d.data(), id: d.id })).filter((m: any) => m.timestamp > oneDayAgo);
            setInterlinkMessages(msgs);
            // Mark as read when viewing
            if (msgs.length > 0) {
                 updateDoc(doc(db, `structures/${structureId}/floors/${floorDocId}/interlinks`, interlinkId), {
                     unreadBy: arrayRemove(authUser.id)
                 }).catch(() => {});
            }
        });

        return () => unsub();
    }, [showInterlinkModal, selectedPartner, authUser, floorDocId]);

    // Handlers
    const sendMessage = async () => {
        if (!inputText.trim() || !authUser || !isAuthorized) return;
        await addDoc(collection(db, `structures/${structureId}/floors/${floorNumber}/messages`), {
            text: inputText,
            sender: authUser.username || 'Citizen',
            senderAvatar: authUser.avatar || DEFAULT_AVATAR,
            timestamp: Date.now()
        });
        setInputText('');
    };

    const handlePickExhibitImage = async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, quality: 0.8 });
        if (!result.canceled && result.assets[0].uri) setExhibitImage(result.assets[0].uri);
    };

    const createExhibit = async () => {
        if (!authUser || !isAuthorized) return;
        const directExhibits = keptPosts.filter(p => p.isDirectExhibit);
        if (directExhibits.length >= 8) {
            Alert.alert('Capacity Reached', 'Store limit: 8 custom exhibits.');
            return;
        }
        setIsUploadingExhibit(true);
        try {
            let imgUrl = exhibitType === 'image' && exhibitImage ? await uploadToCloudinary(exhibitImage, 'image') : null;
            await addDoc(collection(db, `structures/${structureId}/floors/${floorNumber}/keeps`), {
                title: exhibitType === 'text' ? 'FLOOR BULLETIN' : 'ART EXHIBIT',
                description: exhibitText,
                image: imgUrl,
                isDirectExhibit: true,
                authorId: authUser.id,
                authorName: authUser.username || 'Citizen',
                timestamp: Date.now(),
                likes: 0,
                comments: 0,
                middleAction: 'Broadcast'
            });
            setShowExhibitModal(false);
            setExhibitText('');
            setExhibitImage(null);
            import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
        } finally { setIsUploadingExhibit(false); }
    };

    const handleRemoveKeep = async (keepId: string) => {
        if (!floorDocId || !isAuthorized) return;
        Alert.alert('Remove Exhibit', 'Permanently remove this from your storefront?', [
            { text: 'Cancel' },
            { text: 'Remove', style: 'destructive', onPress: async () => {
                await deleteDoc(doc(db, `structures/${structureId}/floors/${floorNumber}/keeps`, keepId));
                import('expo-haptics').then(H => H.impactAsync(H.ImpactFeedbackStyle.Medium));
            }}
        ]);
    };

    const handlePickBanner = async () => {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 0.8 });
        if (!result.canceled && result.assets[0].uri) {
            setIsUploadingBanner(true);
            try {
                const url = await uploadToCloudinary(result.assets[0].uri, 'image');
                if (url) await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId!), { shopBanner: url });
            } finally { setIsUploadingBanner(false); }
        }
    };

    const updateBranding = async () => {
        if (!floorDocId) return;
        await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), {
            shopName: editName.trim(),
            shopDescription: editDesc.trim(),
            shopTheme: editTheme
        });
        setIsEditingBranding(false);
        import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
    };

    const handleStartInterlink = (partner: any) => {
        if (!authUser || partner.id === authUser.id) return;
        setSelectedPartner(partner);
        setShowInterlinkModal(true);
        import('expo-haptics').then(H => H.impactAsync(H.ImpactFeedbackStyle.Medium));
    };

    const handleEndInterlink = async () => {
        if (!selectedPartner || !authUser || !floorDocId) return;
        
        const ids = [authUser.id, selectedPartner.id].sort();
        const interlinkId = `interlink_${ids[0]}_${ids[1]}`;
        const linkRef = doc(db, `structures/${structureId}/floors/${floorDocId}/interlinks`, interlinkId);
        const msgsRef = collection(db, `structures/${structureId}/floors/${floorDocId}/interlinks/${interlinkId}/messages`);
        
        setShowInterlinkModal(false);
        setInterlinkMessages([]);
        setSelectedPartner(null);

        const snap = await getDocs(msgsRef);
        const batch = writeBatch(db);
        snap.docs.forEach(d => batch.delete(d.ref));
        batch.delete(linkRef);
        await batch.commit().catch(() => {});
    };

    const sendInterlinkMessage = async () => {
        if (!interlinkInput.trim() || !selectedPartner || !authUser || !floorDocId) return;
        
        const ids = [authUser.id, selectedPartner.id].sort();
        const interlinkId = `interlink_${ids[0]}_${ids[1]}`;
        
        const linkRef = doc(db, `structures/${structureId}/floors/${floorDocId}/interlinks`, interlinkId);
        await setDoc(linkRef, {
            participants: ids,
            lastUpdated: Date.now(),
            unreadBy: arrayUnion(selectedPartner.id)
        }, { merge: true });

        await addDoc(collection(db, `structures/${structureId}/floors/${floorDocId}/interlinks/${interlinkId}/messages`), {
            text: interlinkInput.trim(),
            senderId: authUser.id,
            senderName: authUser.username || 'Citizen',
            timestamp: Date.now()
        });
        setInterlinkInput('');
    };

    const handleEstablishHome = async () => {
        if (!authUser || !structureId || floorNumber === undefined) return;
        
        try {
            const userRef = doc(db, 'users', authUser.id);
            const userDoc = await getDoc(userRef);
            const now = Date.now();
            const thirtyDays = 30 * 24 * 60 * 60 * 1000;
            if (userDoc.exists()) {
                const uData = userDoc.data();
                const userRank = uData.rank || 8;
                
                // Exempt Ranks 1-3 from the 30-day cooldown
                if (userRank > 3 && uData.lastHomeChange && (now - uData.lastHomeChange < thirtyDays)) {
                    const daysLeft = Math.ceil((thirtyDays - (now - uData.lastHomeChange)) / (24 * 60 * 60 * 1000));
                    Alert.alert('Residency Stability', `The Republic requires 30 days of stability for standard citizens. You can relocate again in ${daysLeft} days.`);
                    return;
                }
            }

            const batch = writeBatch(db);
            
            // Get location names for the profile
            let dName = '';
            let cName = '';
            let vName = '';
            let dId = '';
            let cId = '';
            let vId = '';
            
            const structSnap = await getDoc(doc(db, 'structures', structureId));
            if (structSnap.exists()) {
                const sData = structSnap.data();
                dId = sData.districtId || '';
                cId = sData.countyId || '';
                vId = sData.villageId || '';
                dName = sData.districtName || '';
                cName = sData.countyName || '';
                vName = sData.villageName || '';
            }

            batch.update(userRef, {
                homeStructureId: structureId,
                homeFloorId: floorNumber,
                homeDistrictId: dId,
                homeCountyId: cId,
                homeVillageId: vId,
                homeDistrictName: dName,
                homeCountyName: cName,
                homeVillageName: vName,
                lastHomeChange: now
            });

            await batch.commit();
            setIsOwnerHome(true);
            import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
            Alert.alert('Home Established', 'This floor is now your official Republic residence.');
        } catch (e) {
            console.error(e);
            Alert.alert('Error', 'Failed to establish home.');
        }
    };

    const toggleStoreStatus = async () => {
        if (!floorDocId) return;
        await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { isStoreOpen: !isStoreOpen });
    };

    const togglePrivateLockdown = async () => {
        if (!floorDocId) return;
        await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { isPrivate: !isPrivate });
        import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Warning));
    };

    const purgeBroadcasts = async () => {
        Alert.alert('Purge Chat', 'Delete all messages?', [
            { text: 'Cancel' },
            { text: 'Purge ALL', style: 'destructive', onPress: async () => {
                const snap = await getDocs(collection(db, `structures/${structureId}/floors/${floorNumber}/messages`));
                const batch = writeBatch(db);
                snap.docs.forEach(d => batch.delete(d.ref));
                await batch.commit();
            }}
        ]);
    };

    const purgeExhibits = async () => {
        Alert.alert('Reset Store', 'Delete all exhibits?', [
            { text: 'Cancel' },
            { text: 'Reset ALL', style: 'destructive', onPress: async () => {
                const snap = await getDocs(collection(db, `structures/${structureId}/floors/${floorNumber}/keeps`));
                const batch = writeBatch(db);
                snap.docs.forEach(d => batch.delete(d.ref));
                await batch.commit();
            }}
        ]);
    };

    const toggleRentStatus = async () => {
        if (!floorDocId) return;
        const nextStatus = leaseStatus === 'available' ? 'unavailable' : 'available';
        await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { leaseStatus: nextStatus });
    };

    const handleDirectRent = async () => {
        if (!floorDocId || !rentHandle.trim() || !authUser) return;
        setIsSearchingRenter(true);
        try {
            const q = query(collection(db, 'users'), where('handle', '==', rentHandle.trim()));
            const snap = await getDocs(q);
            if (snap.empty) {
                Alert.alert('Citizen Not Found', 'The handle you entered does not exist in the Republic database.');
                return;
            }
            const tenantData = snap.docs[0].data();
            // Calculation: 1 Month = 30.44 days on average
            const monthMs = 30.44 * 24 * 60 * 60 * 1000;
            const expiresAt = rentDuration === -1 ? -1 : Date.now() + (rentDuration * monthMs);
            
            await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), {
                renter: { id: snap.docs[0].id, handle: rentHandle, name: tenantData.name, expiresAt },
                leaseStatus: 'unavailable'
            });
            setShowRentModal(false);
            setRentHandle('');
            import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
        } finally { setIsSearchingRenter(false); }
    };

    const handleShareHome = async () => {
        if (!floorDocId || !homeHandle.trim() || !authUser) return;
        if (homemates.length >= 2) {
            Alert.alert('Home Capacity Reached', 'A single floor can only host 3 citizens in a Home Circle (Owner + 2 Homemates).');
            return;
        }
        setIsSearchingHomemate(true);
        try {
            const q = query(collection(db, 'users'), where('handle', '==', homeHandle.trim()));
            const snap = await getDocs(q);
            if (snap.empty) {
                Alert.alert('Citizen Not Found', 'The handle you entered does not exist or has not been activated via floor visitation.');
                return;
            }
            const data = snap.docs[0].data();
            const targetUserId = snap.docs[0].id;
            const userRank = data.rank || 8;
            const now = Date.now();
            const thirtyDays = 30 * 24 * 60 * 60 * 1000;
            if (userRank > 3 && data.lastHomeChange && (now - data.lastHomeChange < thirtyDays)) {
                Alert.alert('Residency Restricted', 'This citizen has recently relocated their home. Standard citizens require 30 days of stability before they can move again.');
                return;
            }
            
            // 1. Update the Floor Hub (Homemates list)
            await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), {
                homemates: arrayUnion({ id: targetUserId, handle: homeHandle, name: data.name })
            });

            // 2. Update the Citizen's Profile (Official Move-in)
            await updateDoc(doc(db, 'users', targetUserId), {
                homeStructureId: structureId,
                homeFloorId: floorNumber,
                homeStructureName: shopName || 'Residential Tower',
                lastHomeChange: now
            });

            setShowHomeModal(false);
            setHomeHandle('');
            import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
        } finally { setIsSearchingHomemate(false); }
    };

    const handleTerminateRent = async () => {
        if (!floorDocId) return;
        Alert.alert('Terminate Rental', 'Instantly remove this tenant and reclaim full authority?', [
            { text: 'Cancel' },
            { text: 'Terminate', style: 'destructive', onPress: async () => {
                await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { renter: null, leaseStatus: 'available' });
            }}
        ]);
    };

    const handleUpdateFloorName = async () => {
        if (!floorDocId) return;
        try {
            const finalName = editFloorName.trim().slice(0, 25);
            await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { 
                customName: finalName 
            });
            import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
            Alert.alert('Branding Updated', 'The floor identity has been synchronized.');
        } catch (e) {
            Alert.alert('Error', 'Failed to update floor identity.');
        }
    };

    const handleResidencyRequest = async () => {
        if (!floorDocId || !authUser) return;
        await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), {
            residents: arrayUnion({ id: authUser.id, name: authUser.username || 'Citizen', status: 'pending' })
        });
        import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
    };

    const manageResident = async (residentId: string, action: 'approve' | 'reject') => {
        if (!floorDocId) return;
        const updated = residents.map(r => {
            if (r.id === residentId) return action === 'approve' ? { ...r, status: 'approved' } : null;
            return r;
        }).filter(Boolean);
        await updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { residents: updated });
    };

    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}
        >
            {/* ── VIEW 1: Header ───────────────────────────────────────── */}
            <View style={[styles.header, { borderBottomColor: theme.border }]}>
                <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                    <IconSymbol name="chevron.left" size={24} color={theme.text} />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                    <Text style={[styles.title, { color: theme.text }]}>
                        {floorName || `Floor ${floorNumber}`}
                    </Text>
                    <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                        {floorName ? `LEVEL ${floorNumber} NODE` : 'Tower Network Node'}
                    </Text>
                </View>
                {/* Occupancy pill */}
                <View style={[styles.occupancyPill, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <MaterialCommunityIcons name="account-group" size={14} color={theme.primary} />
                    <Text style={[styles.occupancyText, { color: theme.text }]}>
                        {activeOccupants.length} / {maxCapacity}
                    </Text>
                </View>
            </View>

            {/* ── VIEW 2: Tab bar ──────────────────────────────────────── */}
            <View style={[styles.tabBar, { backgroundColor: 'transparent' }]}>
                {(['room', 'store', 'controls'] as const).map(tab => (
                    <TouchableOpacity
                        key={tab}
                        onPress={() => setActiveTab(tab)}
                        style={[
                            styles.tabItem, 
                            { backgroundColor: activeTab === tab ? theme.primary : theme.card },
                            activeTab === tab && { borderRadius: 12 }
                        ]}
                    >
                        <Text style={[styles.tabText, { color: activeTab === tab ? theme.primaryText : theme.textMuted }]}>
                            {tab.toUpperCase()}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>


            {/* ══════════════════════════════════════════════════════════ */}
            {/*  ROOM TAB                                                  */}
            {/* ══════════════════════════════════════════════════════════ */}
            {activeTab === 'room' && (
                <View style={{ flex: 1 }}>
                    {/* VIEW 3: Citizens present — horizontal avatar scroll */}
                    <View style={[styles.citizenStrip, { borderBottomColor: theme.border }]}>
                        <View style={styles.citizenStripLabel}>
                            <MaterialCommunityIcons name="account-group" size={12} color={theme.primary} />
                            <Text style={[styles.citizenStripText, { color: theme.textMuted }]}>
                                CITIZENS PRESENT IN LAYER
                            </Text>
                        </View>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                            {occupantProfiles.map(p => {
                                const interlink = activeInterlinks.find((i: any) => i.participants.includes(p.id));
                                const hasUnread = interlink?.unreadBy?.includes(authUser?.id);

                                return (
                                    <TouchableOpacity key={p.id} onPress={() => handleStartInterlink(p)} style={styles.avatarWrap}>
                                        <Image
                                            source={{ uri: p.avatar }}
                                            style={[styles.citizenAvatar, p.id === authUser?.id && { borderColor: theme.primary, borderWidth: 2 }]}
                                        />
                                        {hasUnread && p.id !== authUser?.id && (
                                            <View style={[styles.unreadBadge, { backgroundColor: theme.error }]} />
                                        )}
                                        {p.id === authUser?.id && (
                                            <View style={[styles.youTag, { backgroundColor: theme.primary }]}>
                                                <Text style={{ color: theme.primaryText, fontSize: 7, fontWeight: '900' }}>YOU</Text>
                                            </View>
                                        )}
                                    </TouchableOpacity>
                                );
                            })}
                            {occupantProfiles.length === 0 && (
                                <Text style={{ color: theme.textMuted, fontSize: 12, alignSelf: 'center', paddingLeft: 4 }}>No one here yet</Text>
                            )}
                        </ScrollView>
                    </View>

                    {/* VIEW 4: Chat room */}
                    {messages.length === 0 ? (
                        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', opacity: 0.5 }}>
                            <MaterialCommunityIcons name="message-off-outline" size={40} color={theme.textMuted} />
                            <Text style={{ color: theme.textMuted, marginTop: 10, fontSize: 12, fontWeight: 'bold' }}>
                                NO RECENT BROADCASTS
                            </Text>
                        </View>
                    ) : (
                        <FlatList
                            data={messages}
                            keyExtractor={item => item.id}
                            contentContainerStyle={styles.msgList}
                            renderItem={({ item }) => (
                                <View style={[styles.msgRow, item.sender === authUser?.username && styles.myMsgRow]}>
                                    <Image source={{ uri: item.senderAvatar }} style={styles.msgAvatar} />
                                    <View style={[styles.msgBubble, {
                                        backgroundColor: item.sender === authUser?.username ? theme.primary : theme.card
                                    }]}>
                                        <Text style={[styles.msgText, {
                                            color: item.sender === authUser?.username ? theme.primaryText : theme.text
                                        }]}>{item.text}</Text>
                                    </View>
                                    {item.sender === authUser?.username && authUser?.id === floorOwnerId && (
                                        <TouchableOpacity onPress={async () => {
                                            await deleteDoc(doc(db, `structures/${structureId}/floors/${floorNumber}/messages`, item.id));
                                        }} style={styles.deleteMsgBtn}>
                                            <MaterialCommunityIcons name="trash-can-outline" size={14} color={theme.textMuted} />
                                        </TouchableOpacity>
                                    )}
                                </View>
                            )}
                        />
                    )}

                    <View style={[styles.chatInput, { borderTopColor: theme.border, paddingBottom: insets.bottom + 16 }]}>
                        <TextInput
                            value={inputText}
                            onChangeText={setInputText}
                            placeholder="Broadcast to Floor..."
                            placeholderTextColor={theme.textMuted}
                            style={[styles.chatInputField, { backgroundColor: theme.card, color: theme.text }]}
                            onSubmitEditing={sendMessage}
                            returnKeyType="send"
                        />
                        <TouchableOpacity onPress={sendMessage} style={[styles.sendBtn, { backgroundColor: theme.primary }]}>
                            <MaterialCommunityIcons name="send" size={18} color={theme.primaryText} />
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            {/* ══════════════════════════════════════════════════════════ */}
            {/*  STORE TAB                                                 */}
            {/* ══════════════════════════════════════════════════════════ */}
            {activeTab === 'store' && (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
                    {/* Curate button */}
                    {(authUser?.id === floorOwnerId || isHost) && (
                        <TouchableOpacity
                            onPress={() => setShowExhibitModal(true)}
                            style={[styles.curateBar, { borderColor: theme.primary }]}
                        >
                            <MaterialCommunityIcons name="plus-circle" size={18} color={theme.primary} />
                            <Text style={[styles.curateText, { color: theme.primary }]}>CURATE STOREFRONT</Text>
                        </TouchableOpacity>
                    )}

                    {/* Banner card */}
                    <View style={[styles.bannerCard, {
                        backgroundColor: shopTheme === 'Light' ? '#fff' : shopTheme === 'Glass' ? 'rgba(255,255,255,0.05)' : theme.primary
                    }]}>
                        {shopBanner && (
                            <>
                                <Image source={{ uri: shopBanner }} style={[StyleSheet.absoluteFill, { opacity: 0.55, borderRadius: 16 }]} />
                                <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.28)', borderRadius: 16 }]} />
                            </>
                        )}
                        <View style={styles.bannerBadgeRow}>
                            <View style={[styles.openBadge, { backgroundColor: isStoreOpen ? '#00C853' : '#FF3B30' }]}>
                                <Text style={styles.openBadgeText}>{isStoreOpen ? 'OPEN' : 'CLOSED'}</Text>
                            </View>
                        </View>
                        <Text style={[styles.bannerTitle, { color: shopTheme === 'Light' ? '#000' : '#fff' }]}>
                            {shopName.toUpperCase()}
                        </Text>
                        <Text style={[styles.bannerDesc, { color: shopTheme === 'Light' ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.85)' }]}>
                            {shopDescription}
                        </Text>
                    </View>

                    {/* Exhibits */}
                    {keptPosts.length === 0 ? (
                        <View style={styles.emptyStore}>
                            <MaterialCommunityIcons name="package-variant-closed" size={44} color={theme.textMuted} />
                            <Text style={[styles.emptyStoreText, { color: theme.textMuted }]}>NO EXHIBITS CURATED</Text>
                        </View>
                    ) : (
                        <View style={{ paddingHorizontal: 15, gap: 12 }}>
                            {keptPosts.map(item => (
                                <PostCard key={item.id} post={item} allowDelete={isAuthorized} onRemoveKeep={() => handleRemoveKeep(item.id)} />
                            ))}
                        </View>
                    )}
                </ScrollView>
            )}

            {/* ══════════════════════════════════════════════════════════ */}
            {/*  CONTROLS TAB                                              */}
            {/* ══════════════════════════════════════════════════════════ */}
            {activeTab === 'controls' && (
                <ScrollView contentContainerStyle={[styles.controlsScroll, { paddingBottom: insets.bottom + 60 }]}>
                    {isHost || floorOwnerId === authUser?.id ? (
                        <>
                            {/* ── Ownership Console ──── */}
                            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Ownership Console</Text>

                            {/* Store Status */}
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card }]}>
                                <Text style={[styles.ctrlLabel, { color: theme.text }]}>Store Status</Text>
                                <TouchableOpacity
                                    onPress={toggleStoreStatus}
                                    style={[styles.ctrlPill, { backgroundColor: isStoreOpen ? '#00C853' : theme.error }]}
                                >
                                    <Text style={styles.ctrlPillText}>{isStoreOpen ? 'ACTIVE' : 'OFFLINE'}</Text>
                                </TouchableOpacity>
                            </View>

                            {/* Rental Status */}
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card }]}>
                                <Text style={[styles.ctrlLabel, { color: theme.text }]}>Rental Status</Text>
                                {renter ? (
                                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                        <Text style={{ color: theme.primary, fontWeight: '900', fontSize: 11 }}>
                                            RENTED TO {renter.handle?.toUpperCase()}
                                        </Text>
                                        {authUser?.id === floorOwnerId && (
                                            <TouchableOpacity onPress={handleTerminateRent}>
                                                <Text style={{ color: theme.error, fontSize: 10, fontWeight: '800' }}>TERMINATE</Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                ) : (
                                    <TouchableOpacity
                                        onPress={() => setShowRentModal(true)}
                                        style={[styles.ctrlPill, { backgroundColor: theme.primary }]}
                                    >
                                        <Text style={styles.ctrlPillText}>INITIATE RENTAL</Text>
                                    </TouchableOpacity>
                                )}
                            </View>

                            {/* Private Lockdown */}
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card }]}>
                                <Text style={[styles.ctrlLabel, { color: theme.text }]}>Private Lockdown</Text>
                                <TouchableOpacity
                                    onPress={togglePrivateLockdown}
                                    style={[styles.ctrlPill, { backgroundColor: isPrivate ? theme.error : '#00897B' }]}
                                >
                                    <Text style={styles.ctrlPillText}>{isPrivate ? 'LOCKED' : 'PUBLIC'}</Text>
                                </TouchableOpacity>
                            </View>

                            {/* Establish Residence */}
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card }]}>
                                <Text style={[styles.ctrlLabel, { color: theme.text }]}>Establish Residence</Text>
                                <TouchableOpacity
                                    onPress={isOwnerHome ? undefined : handleEstablishHome}
                                    style={[styles.ctrlPill, { backgroundColor: isOwnerHome ? '#00C853' : theme.primary }]}
                                >
                                    <Text style={styles.ctrlPillText}>{isOwnerHome ? 'HOME ✓' : 'SET AS HOME'}</Text>
                                </TouchableOpacity>
                            </View>

                            {/* Public Availability */}
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card }]}>
                                <Text style={[styles.ctrlLabel, { color: theme.text }]}>Public Availability</Text>
                                <TouchableOpacity
                                    onPress={toggleRentStatus}
                                    style={[styles.ctrlPill, { backgroundColor: leaseStatus === 'available' ? '#00C853' : theme.border }]}
                                >
                                    <Text style={styles.ctrlPillText}>
                                        {leaseStatus === 'available' ? 'LISTED' : 'OFF-MARKET'}
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            {/* ── Identity & Branding ── */}
                            <Text style={[styles.sectionLabel, { color: theme.textMuted, marginTop: 20 }]}>IDENTITY &amp; BRANDING</Text>

                            {/* Custom Floor Name */}
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card, flexDirection: 'column', alignItems: 'flex-start', gap: 10 }]}>
                                <Text style={[styles.miniLabel, { color: theme.textMuted }]}>CUSTOM FLOOR NAME</Text>
                                <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
                                    <TextInput
                                        style={[styles.nameInput, { backgroundColor: theme.background, borderColor: theme.border, color: theme.text, flex: 1 }]}
                                        placeholder="e.g. SKY LOUNGE"
                                        placeholderTextColor={theme.textMuted}
                                        value={editFloorName}
                                        onChangeText={setEditFloorName}
                                        maxLength={25}
                                    />
                                    <TouchableOpacity
                                        onPress={handleUpdateFloorName}
                                        style={[styles.saveNameBtn, { backgroundColor: theme.primary }]}
                                    >
                                        <Text style={{ color: theme.primaryText, fontWeight: '800', fontSize: 12 }}>SAVE</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Capacity Control */}
                            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Capacity Control (1 – 200)</Text>
                            <View style={[styles.ctrlCard, { backgroundColor: theme.card }]}>
                                <View style={{ flex: 1 }}>
                                    <Text style={[styles.ctrlLabel, { color: theme.text }]}>Max Occupancy</Text>
                                    <Text style={{ color: theme.textMuted, fontSize: 11 }}>Block entry when limit is reached</Text>
                                </View>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                                    <TouchableOpacity
                                        onPress={() => floorDocId && updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { maxCapacity: Math.max(1, maxCapacity - 1) })}
                                        style={[styles.stepBtn, { borderColor: theme.border }]}
                                    >
                                        <MaterialCommunityIcons name="minus" size={18} color={theme.text} />
                                    </TouchableOpacity>
                                    <Text style={{ color: theme.primary, fontSize: 20, fontWeight: '900', minWidth: 36, textAlign: 'center' }}>{maxCapacity}</Text>
                                    <TouchableOpacity
                                        onPress={() => floorDocId && updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { maxCapacity: Math.min(200, maxCapacity + 1) })}
                                        style={[styles.stepBtn, { borderColor: theme.border }]}
                                    >
                                        <MaterialCommunityIcons name="plus" size={18} color={theme.text} />
                                    </TouchableOpacity>
                                </View>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
                                {[25, 50, 100, 200].map(v => (
                                    <TouchableOpacity
                                        key={v}
                                        onPress={() => floorDocId && updateDoc(doc(db, `structures/${structureId}/floors`, floorDocId), { maxCapacity: v })}
                                        style={[styles.capChip, { backgroundColor: maxCapacity === v ? theme.primary : 'transparent', borderColor: theme.border }]}
                                    >
                                        <Text style={{ color: maxCapacity === v ? '#fff' : theme.text, fontSize: 11, fontWeight: '700' }}>{v}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {/* Residency Applications */}
                            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Residency Applications</Text>
                            {residents.filter(r => r.status === 'pending').length === 0 ? (
                                <Text style={{ color: theme.textMuted, fontSize: 13, textAlign: 'center', marginBottom: 20 }}>
                                    No pending applications.
                                </Text>
                            ) : residents.filter(r => r.status === 'pending').map(pending => (
                                <View key={pending.id} style={[styles.ctrlCard, { backgroundColor: theme.card, marginBottom: 8 }]}>
                                    <Text style={{ color: theme.text, flex: 1, fontWeight: '600' }}>{pending.name}</Text>
                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        <TouchableOpacity onPress={() => manageResident(pending.id, 'approve')} style={styles.approveBtn}>
                                            <MaterialCommunityIcons name="check" size={16} color="#fff" />
                                        </TouchableOpacity>
                                        <TouchableOpacity onPress={() => manageResident(pending.id, 'reject')} style={styles.rejectBtn}>
                                            <MaterialCommunityIcons name="close" size={16} color="#fff" />
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            ))}

                            {/* Edit Store Branding */}
                            <TouchableOpacity
                                onPress={() => { setEditName(shopName); setEditDesc(shopDescription); setEditTheme(shopTheme); setIsEditingBranding(true); }}
                                style={[styles.brandingBtn, { backgroundColor: theme.primary }]}
                            >
                                <Text style={{ color: theme.primaryText, fontWeight: '900', fontSize: 13, letterSpacing: 0.5 }}>
                                    EDIT STORE BRANDING
                                </Text>
                            </TouchableOpacity>

                            {/* Dangerous Actions */}
                            <View style={{ height: 32 }} />
                            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>Dangerous Actions</Text>
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <TouchableOpacity onPress={purgeBroadcasts} style={[styles.dangerBtn, { flex: 1 }]}>
                                    <Text style={styles.dangerText}>PURGE CHAT</Text>
                                </TouchableOpacity>
                                <TouchableOpacity onPress={purgeExhibits} style={[styles.dangerBtn, { flex: 1 }]}>
                                    <Text style={styles.dangerText}>RESET STORE</Text>
                                </TouchableOpacity>
                            </View>
                        </>
                    ) : (
                        /* Non-owner view */
                        <View style={{ alignItems: 'center', marginTop: 80 }}>
                            <MaterialCommunityIcons
                                name={hasRequested ? 'timer-sand' : leaseStatus === 'available' ? 'file-document-edit-outline' : 'lock-outline'}
                                size={56}
                                color={theme.primary}
                            />
                            <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800', marginTop: 20, textAlign: 'center' }}>
                                {hasRequested ? 'Application Under Review' : leaseStatus === 'available' ? 'Floor Available for Rent' : 'Private Holding'}
                            </Text>
                            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 10, paddingHorizontal: 40 }}>
                                {hasRequested
                                    ? 'The floor owner has been notified of your request.'
                                    : leaseStatus === 'available'
                                        ? 'Submit an application to become a verified resident of this floor.'
                                        : 'This floor is not currently accepting new residents.'}
                            </Text>
                            {leaseStatus === 'available' && !hasRequested && !isResident && (
                                <TouchableOpacity
                                    onPress={handleResidencyRequest}
                                    style={[styles.brandingBtn, { backgroundColor: theme.primary, width: '80%', marginTop: 30 }]}
                                >
                                    <Text style={{ color: theme.primaryText, fontWeight: 'bold' }}>SIGN RENTAL REQUEST</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    )}
                </ScrollView>
            )}

            {/* ══════════════════════════════════════════════════════════ */}
            {/*  MODALS (all logic preserved)                              */}
            {/* ══════════════════════════════════════════════════════════ */}

            {/* Branding Modal */}
            <Modal visible={isEditingBranding} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetOverlay}>
                    <View style={[styles.sheet, { backgroundColor: theme.background, marginBottom: insets.bottom }]}>
                        <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
                        <Text style={[styles.sheetTitle, { color: theme.text }]}>Store Settings</Text>
                        <TextInput style={[styles.modalInput, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]} value={editName} onChangeText={setEditName} placeholder="Shop Name" placeholderTextColor={theme.textMuted} />
                        <TextInput style={[styles.modalInput, { backgroundColor: theme.card, color: theme.text, height: 80, borderColor: theme.border }]} value={editDesc} onChangeText={setEditDesc} multiline placeholder="Description" placeholderTextColor={theme.textMuted} />
                        <TouchableOpacity onPress={handlePickBanner} style={[styles.dashedBtn, { borderColor: theme.border }]}>
                            <Text style={{ color: theme.primary, fontWeight: '700' }}>{isUploadingBanner ? 'UPLOADING...' : 'CHANGE BANNER IMAGE'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={updateBranding} style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]}>
                            <Text style={{ color: theme.primaryText, fontWeight: '900' }}>SAVE STOREFRONT</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setIsEditingBranding(false)} style={{ marginTop: 15, alignItems: 'center' }}>
                            <Text style={{ color: theme.error }}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Direct Rental Modal */}
            <Modal visible={showRentModal} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetOverlay}>
                    <View style={[styles.sheet, { backgroundColor: theme.background, marginBottom: insets.bottom }]}>
                        <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
                        <Text style={[styles.sheetTitle, { color: theme.text }]}>Direct Rental Console</Text>
                        <Text style={[styles.miniLabel, { color: theme.textMuted, marginBottom: 8 }]}>TENANT IDENTITY HANDLE</Text>
                        <TextInput style={[styles.modalInput, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]} value={rentHandle} onChangeText={setRentHandle} placeholder="@handle" placeholderTextColor={theme.textMuted} autoCapitalize="none" />
                        <Text style={[styles.miniLabel, { color: theme.textMuted, marginBottom: 8 }]}>RENTAL DURATION</Text>
                        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
                            {[{ l: '1 MONTH', v: 1 }, { l: '3 MONTHS', v: 3 }, { l: '6 MONTHS', v: 6 }].map(d => (
                                <TouchableOpacity key={d.l} onPress={() => setRentDuration(d.v)} style={[styles.durationChip, { backgroundColor: rentDuration === d.v ? theme.primary : theme.card, borderColor: theme.border }]}>
                                    <Text style={{ color: rentDuration === d.v ? '#fff' : theme.text, fontWeight: '700', fontSize: 12 }}>{d.l}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <TouchableOpacity onPress={handleDirectRent} style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]} disabled={isSearchingRenter}>
                            <Text style={{ color: theme.primaryText, fontWeight: '900' }}>{isSearchingRenter ? 'SEARCHING...' : 'FINALIZE RENTAL'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setShowRentModal(false)} style={{ marginTop: 15, alignItems: 'center' }}>
                            <Text style={{ color: theme.error }}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Share Home Modal */}
            <Modal visible={showHomeModal} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetOverlay}>
                    <View style={[styles.sheet, { backgroundColor: theme.background, marginBottom: insets.bottom }]}>
                        <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
                        <Text style={[styles.sheetTitle, { color: theme.text }]}>Share Home Protocol</Text>
                        <Text style={[styles.miniLabel, { color: theme.textMuted, marginBottom: 8 }]}>CITIZEN HANDLE</Text>
                        <TextInput style={[styles.modalInput, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]} value={homeHandle} onChangeText={setHomeHandle} placeholder="@citizen" placeholderTextColor={theme.textMuted} />
                        <TouchableOpacity onPress={handleShareHome} style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]} disabled={isSearchingHomemate}>
                            <Text style={{ color: theme.primaryText, fontWeight: '900' }}>{isSearchingHomemate ? 'SCANNING...' : 'EXTEND INVITATION'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setShowHomeModal(false)} style={{ marginTop: 15, alignItems: 'center' }}>
                            <Text style={{ color: theme.error }}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Exhibit Modal */}
            <Modal visible={showExhibitModal} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetOverlay}>
                    <View style={[styles.sheet, { backgroundColor: theme.background, marginBottom: insets.bottom }]}>
                        <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
                        <Text style={[styles.sheetTitle, { color: theme.text }]}>New Exhibit</Text>
                        <TextInput style={[styles.modalInput, { backgroundColor: theme.card, color: theme.text, height: 100, borderColor: theme.border }]} value={exhibitText} onChangeText={setExhibitText} multiline placeholder="Exhibit caption..." placeholderTextColor={theme.textMuted} />
                        <TouchableOpacity onPress={handlePickExhibitImage} style={[styles.dashedBtn, { borderColor: theme.border }]}>
                            <Text style={{ color: theme.primary, fontWeight: '700' }}>{exhibitImage ? '✓ IMAGE ATTACHED' : 'ADD IMAGE'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={createExhibit} style={[styles.modalPrimaryBtn, { backgroundColor: theme.primary }]}>
                            <Text style={{ color: theme.primaryText, fontWeight: '900' }}>{isUploadingExhibit ? 'CURATING...' : 'PUBLISH EXHIBIT'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => setShowExhibitModal(false)} style={{ marginTop: 15, alignItems: 'center' }}>
                            <Text style={{ color: theme.error }}>Discard</Text>
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* Proximity Interlink Modal */}
            <Modal visible={showInterlinkModal} animationType="slide" transparent>
                <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.interlinkFull, { backgroundColor: theme.background, paddingTop: insets.top }]}>
                    <View style={[styles.interlinkHeader, { borderBottomColor: theme.border }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                            <Image source={{ uri: selectedPartner?.avatar }} style={styles.interlinkAvatar} />
                            <View>
                                <Text style={[styles.interlinkTitle, { color: theme.text }]}>PROXIMITY INTERLINK</Text>
                                <Text style={{ color: theme.primary, fontSize: 10, fontWeight: 'bold' }}>WITH {selectedPartner?.username?.toUpperCase()}</Text>
                            </View>
                        </View>
                        <TouchableOpacity onPress={handleEndInterlink} style={{ padding: 8 }}>
                            <MaterialCommunityIcons name="close-network" size={24} color={theme.error} />
                        </TouchableOpacity>
                    </View>
                    <View style={[styles.ephemerBanner, { backgroundColor: theme.primary + '12' }]}>
                        <MaterialCommunityIcons name="security" size={12} color={theme.primary} />
                        <Text style={{ color: theme.primary, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 }}>EPHEMERAL CHANNEL • PURGE ON DEPARTURE</Text>
                    </View>
                    <FlatList data={interlinkMessages} keyExtractor={item => item.id} contentContainerStyle={{ padding: 20 }}
                        renderItem={({ item }) => (
                            <View style={[styles.interlinkRow, item.senderId === authUser?.id && styles.myInterlinkRow]}>
                                <View style={[styles.interlinkBubble, { backgroundColor: item.senderId === authUser?.id ? theme.primary : theme.card }]}>
                                    <Text style={[styles.interlinkMsg, { color: item.senderId === authUser?.id ? theme.primaryText : theme.text }]}>{item.text}</Text>
                                </View>
                            </View>
                        )}
                    />
                    <View style={[styles.chatInput, { borderTopColor: theme.border, paddingBottom: insets.bottom + 16 }]}>
                        <TextInput value={interlinkInput} onChangeText={setInterlinkInput} placeholder="Private Transmission..." placeholderTextColor={theme.textMuted} style={[styles.chatInputField, { backgroundColor: theme.card, color: theme.text }]} />
                        <TouchableOpacity onPress={sendInterlinkMessage} style={[styles.sendBtn, { backgroundColor: theme.primary }]}>
                            <MaterialCommunityIcons name="send" size={18} color={theme.primaryText} />
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container:       { flex: 1 },

    // ── Header ──────────────────────────────────────────────────────────────
    header:          { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth },
    closeBtn:        { padding: 6, marginRight: 10 },
    title:           { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
    subtitle:        { fontSize: 11, marginTop: 1, fontWeight: '500' },
    occupancyPill:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
    occupancyText:   { fontSize: 13, fontWeight: '800' },

    // ── Tab bar ─────────────────────────────────────────────────────────────
    tabBar:          { flexDirection: 'row', marginHorizontal: 20, marginVertical: 14, gap: 10 },
    tabItem:         { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
    tabText:         { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },

    // ── Room / citizen strip ─────────────────────────────────────────────────
    citizenStrip:    { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
    citizenStripLabel:{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
    citizenStripText:{ fontSize: 9, fontWeight: '900', letterSpacing: 1 },
    avatarWrap:      { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
    citizenAvatar:   { width: 46, height: 46, borderRadius: 23 },
    unreadBadge:     { position: 'absolute', top: 0, right: 0, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#0B2038' },
    youTag:          { position: 'absolute', bottom: -2, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 6 },

    // ── Chat ────────────────────────────────────────────────────────────────
    msgList:         { padding: 16, gap: 4 },
    msgRow:          { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginBottom: 10 },
    myMsgRow:        { flexDirection: 'row-reverse' },
    msgAvatar:       { width: 28, height: 28, borderRadius: 14 },
    msgBubble:       { padding: 12, borderRadius: 18, maxWidth: '78%' },
    msgText:         { fontSize: 15, lineHeight: 21 },
    deleteMsgBtn:    { padding: 4, alignSelf: 'center' },
    chatInput:       { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
    chatInputField:  { flex: 1, padding: 12, borderRadius: 22, fontSize: 15 },
    sendBtn:         { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },

    // ── Store ───────────────────────────────────────────────────────────────
    curateBar:       { margin: 15, padding: 16, borderRadius: 14, borderStyle: 'dashed', borderWidth: 1.5, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10 },
    curateText:      { fontWeight: '900', fontSize: 13, letterSpacing: 0.5 },
    bannerCard:      { marginHorizontal: 15, marginBottom: 16, borderRadius: 16, padding: 22, minHeight: 160, justifyContent: 'flex-end', overflow: 'hidden' },
    bannerBadgeRow:  { marginBottom: 10 },
    openBadge:       { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
    openBadgeText:   { color: '#fff', fontSize: 10, fontWeight: '900' },
    bannerTitle:     { fontSize: 28, fontWeight: '900', letterSpacing: -0.5 },
    bannerDesc:      { fontSize: 13, marginTop: 4, fontWeight: '500' },
    emptyStore:      { alignItems: 'center', paddingVertical: 40 },
    emptyStoreText:  { marginTop: 10, fontSize: 12, fontWeight: '900' },

    // ── Controls ────────────────────────────────────────────────────────────
    controlsScroll:  { paddingHorizontal: 20, paddingTop: 8 },
    sectionLabel:    { fontSize: 12, fontWeight: '900', letterSpacing: 1.5, marginBottom: 12 },
    ctrlCard:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18, borderRadius: 14, marginBottom: 10 },
    ctrlLabel:       { fontSize: 15, fontWeight: '700' },
    ctrlPill:        { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
    ctrlPillText:    { color: '#fff', fontSize: 11, fontWeight: '900' },
    miniLabel:       { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
    nameInput:       { padding: 12, borderRadius: 10, borderWidth: 1, fontSize: 13 },
    saveNameBtn:     { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
    stepBtn:         { width: 36, height: 36, borderRadius: 18, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
    capChip:         { flex: 1, paddingVertical: 9, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
    approveBtn:      { backgroundColor: '#00C853', padding: 7, borderRadius: 8 },
    rejectBtn:       { backgroundColor: '#FF3B30', padding: 7, borderRadius: 8 },
    brandingBtn:     { padding: 18, borderRadius: 14, alignItems: 'center', marginBottom: 8 },
    dangerBtn:       { padding: 15, borderRadius: 14, borderWidth: 1.5, borderColor: '#FF3B30', alignItems: 'center' },
    dangerText:      { color: '#FF3B30', fontWeight: '900', fontSize: 12, letterSpacing: 0.5 },

    // ── Bottom sheets (modals) ───────────────────────────────────────────────
    sheetOverlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
    sheet:           { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 28 },
    sheetHandle:     { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
    sheetTitle:      { fontSize: 22, fontWeight: '900', marginBottom: 20 },
    modalInput:      { padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 14, fontSize: 14 },
    dashedBtn:       { padding: 16, borderRadius: 12, borderStyle: 'dashed', borderWidth: 1, alignItems: 'center', marginBottom: 16 },
    modalPrimaryBtn: { padding: 18, borderRadius: 14, alignItems: 'center' },
    durationChip:    { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center' },

    // ── Interlink full-screen ───────────────────────────────────────────────
    interlinkFull:   { flex: 1 },
    interlinkHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: StyleSheet.hairlineWidth },
    interlinkAvatar: { width: 44, height: 44, borderRadius: 22 },
    interlinkTitle:  { fontSize: 15, fontWeight: '900' },
    ephemerBanner:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 },
    interlinkRow:    { flexDirection: 'row', marginBottom: 10 },
    myInterlinkRow:  { justifyContent: 'flex-end' },
    interlinkBubble: { padding: 12, borderRadius: 18, maxWidth: '78%' },
    interlinkMsg:    { fontSize: 15, lineHeight: 22 },
});