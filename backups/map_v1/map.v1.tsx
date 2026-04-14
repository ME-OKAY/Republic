import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert, useWindowDimensions, TextInput as RNTextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming, 
  interpolate,
} from 'react-native-reanimated';
import { HexMap, Hex } from '@/components/HexMap';
import { InteractiveMapFrame } from '@/components/InteractiveMapFrame';
import { db } from '@/lib/firebase';
import { 
    writeBatch,
    collection,
    query,
    where,
    onSnapshot,
    doc,
    addDoc,
    updateDoc,
    getDoc,
    getDocs,
    setDoc
} from 'firebase/firestore';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { formatLocation } from '@/lib/utils';
import { FloorModule } from '@/components/FloorModule';
import { useLocation } from '@/contexts/LocationContext';
import { 
    getRings, 
    getDeterministicCount, 
    axialToPixel, 
    pixelToAxial, 
    getMapBounds 
} from '@/lib/mapUtils';
import { HeaderCard } from '@/components/ui/HeaderCard';
import { BuildingGraphic } from '@/components/BuildingGraphic';

const LEVELS = ['Republic', 'District', 'County', 'Village'];


export default function MapScreen() {
  const [level, setLevel] = useState(0);
  const [path, setPath] = useState<{id: string, label: string}[]>([]);
  const [entities, setEntities] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  
  const [buildModal, setBuildModal] = useState(false);
  const [selectedPlot, setSelectedPlot] = useState<Hex | null>(null);
  const [structures, setStructures] = useState<any[]>([]);
  const [legacyCount, setLegacyCount] = useState(0);
  const [isRecovering, setIsRecovering] = useState(false);
  
  const [isBuildMode, setIsBuildMode] = useState(false);
  const [buildFloors, setBuildFloors] = useState(1);
  const [buildName, setBuildName] = useState('');
  const [buildShape, setBuildShape] = useState('Square');
  const [detailModal, setDetailModal] = useState(false);
  const [selectedStructure, setSelectedStructure] = useState<any>(null);
  const [isInteriorView, setIsInteriorView] = useState(false);
  const [activeFloor, setActiveFloor] = useState<number | null>(null);
  const [bootingLevel, setBootingLevel] = useState('Initializing...');
  const mapFrameRef = useRef<any>(null);

  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  // Animation values
  const mapScale = useSharedValue(1);
  const mapOpacity = useSharedValue(1);
  const interiorOpacity = useSharedValue(0);
  const levelOpacity = useSharedValue(1);
  const [currentScan, setCurrentScan] = useState<{name: string, q: number, r: number} | null>(null);
  const { 
    setScoutLocation, 
    setScoutPath, 
    setScoutLevel,
    isPreloading,
    preloadedDistricts 
  } = useLocation();
  const SQRT3 = Math.sqrt(3);
  const { width: screenWidth } = useWindowDimensions();
  const dwellTimer = useRef<any>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const { user } = useAuth();

  const animatedMapStyle = useAnimatedStyle(() => ({
    opacity: mapOpacity.value,
    transform: [{ scale: mapScale.value }]
  }));

  const animatedInteriorStyle = useAnimatedStyle(() => ({
    opacity: interiorOpacity.value,
    transform: [{ translateY: interpolate(interiorOpacity.value, [0, 1], [50, 0]) }]
  }));

  const enterStructure = () => {
    mapScale.value = 3;
    mapOpacity.value = 0;
    interiorOpacity.value = 1;
    setIsInteriorView(true);
  };

  const exitStructure = () => {
    mapScale.value = 1;
    mapOpacity.value = 1;
    interiorOpacity.value = 0;
    setIsInteriorView(false);
  };

  // 1. Listen for structures in the current village AND sync scouts
  useEffect(() => {
    setScoutLevel(level);
    setScoutPath(path.map((p, i) => ({ id: p.id, label: p.label, level: i + 1 })));

    if (level === 3 && path.length === 3) {
      const villageId = path[2].id;
      const q = query(collection(db, 'structures'), where('villageId', '==', villageId));
      
      const unsub = onSnapshot(q, (snap) => {
        setStructures(snap.docs.map(d => ({ ...d.data(), id: d.id })));
      });
      return () => unsub();
    } else {
        setStructures([]);
    }
  }, [level, path]);

  // 1b. Sync User Profile - AUTO-INIT if missing
  useEffect(() => {
    if (!user) return;
    const userRef = doc(db, 'users', user.id);
    
    // 1c. Legacy Structure Search (Recover Lost Buildings)
    const qLegacy = query(collection(db, 'structures'), where('ownerId', '==', user.id));
    const unsubLegacy = onSnapshot(qLegacy, (snap) => {
        const legacy = snap.docs.filter(d => {
            const vid = d.data().villageId || '';
            return !vid.includes('district-'); // Legacy IDs don't follow the new mathematical format
        });
        setLegacyCount(legacy.length);
    });

    const unsub = onSnapshot(userRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setUserProfile({ ...data, id: snap.id });
      }
    });

    return () => unsub();
  }, [user]);

  // Sync scout position logic removed as HUD is decommissioned



  // No-op for background bootstrap as we are now purely mathematical
  const bootstrapDistricts = async () => {};

  // 2. Mathematical Generation Sequence
  useEffect(() => {
    setCurrentScan(null);
    if (dwellTimer.current) clearTimeout(dwellTimer.current);

    const generateLocalGrid = () => {
      // Instant transition now that map is mathematical
      setLoading(false);
      levelOpacity.value = 1;
    };
    generateLocalGrid();
  }, [level, path]);

  const hexes = useMemo(() => {
    let count = 26; // District Level
    if (level === 1) count = 37; // County
    if (level === 2) count = 61; // Village
    if (level === 3) count = 217; // Plot

    const coords = getRings(count);
    const parentId = path.length > 0 ? path[path.length - 1].id : 'republic';

    return coords.map((c, i) => {
        const id = `${parentId}/${(LEVELS[level + 1] || 'plot').toLowerCase()}-${c.q},${c.r}`;
        let label = '';
        let type: 'Capitol' | 'Normal' | 'Buildable' = 'Normal';

        if (level === 0) {
            label = `${String.fromCharCode(65 + i)}`;
            if (i === 0) type = 'Capitol';
        } else if (level === 1) {
            label = `${i + 1}`;
        } else if (level === 2) {
            label = `${i + 1}`;
        } else {
            label = `${i + 1}`;
            type = 'Buildable';
        }

        return {
            id,
            q: c.q,
            r: c.r,
            label,
            type
        } as Hex;
    });
  }, [level, path]);

  const handleHexPress = async (hex: Hex) => {
    // Update HUD immediately with the tapped hex's name
    const tappedIndex = hexes.findIndex(h => h.q === hex.q && h.r === hex.r);
    // HUD sync removed as HUD is decommissioned

    if (level < 3) {
      const category = level === 0 ? "DISTRICT" : level === 1 ? "COUNTY" : "VILLAGE";
      const newPath = [...path, { id: hex.id || 'unknown', label: `${category} ${hex.label}`.toUpperCase() }];
      
      const pos = axialToPixel(hex.q, hex.r, 20);
      mapFrameRef.current?.animateTo(-pos.x * 2, -pos.y * 2, 0);
      
      levelOpacity.value = 1;
      setPath(newPath);
      setLevel(level + 1);
      mapFrameRef.current?.resetCamera(false);
      
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      const struct = structures.find(s => s.q === hex.q && s.r === hex.r);
      if (isBuildMode) {
        if (struct) return; 
        setSelectedPlot(hex);
        setBuildModal(true);
      } else if (struct) {
        setSelectedStructure(struct);
        setDetailModal(true);
      }
    }
  };

  // Simple HUD name generator — derive name directly from the hex + its index
  const getHexDisplayName = useCallback((hex: Hex, index: number): string => {
    if (level === 3) return `PLOT ${index + 1}`;
    if (level === 0) return `DISTRICT ${String.fromCharCode(65 + index)}`;
    const identifyAs = level === 1 ? 'COUNTY' : 'VILLAGE';
    return hex.label && hex.label !== 'Unknown' ? hex.label : `${identifyAs} ${index + 1}`;
  }, [level]);

  // HUD identification logic removed for performance optimization

  // 3. No-op Bootstrap Children useEffect
  useEffect(() => {
      // Historical bootstrap logic removed for pure math transition.
  }, [level, entities, loading]);

  const traverseBack = (idx: number) => {
    levelOpacity.value = 1;
    setLevel(idx);
    setPath(path.slice(0, idx));
    if (idx < 3) setIsBuildMode(false);
    mapFrameRef.current?.resetCamera();
  };

  const handleBuild = async () => {
    if (!selectedPlot || path.length < 3 || !userProfile || isBuilding || !user) return;
    
    setIsBuilding(true);
    try {

        const districtId = path[0].id;
        const countyId = path[1].id;
        const villageId = path[2].id;

        const newStructure = {
            name: buildName.trim() || 'Custom Tower', 
            floors: buildFloors, 
            shape: buildShape,
            q: selectedPlot.q, 
            r: selectedPlot.r, 
            districtId,
            countyId,
            villageId,
            districtName: path[0].label,
            countyName: path[1].label,
            villageName: path[2].label,
            ownerId: user.id,
            isPrivate: false,
            createdAt: new Date().toISOString()
        };
        
        const structRef = await addDoc(collection(db, 'structures'), newStructure);
        
        const floorPromises = [];
        for (let i = 1; i <= newStructure.floors; i++) {
            floorPromises.push(addDoc(collection(db, `structures/${structRef.id}/floors`), {
                floorNumber: i, 
                chat: [], 
                content: '', 
                ownerId: user.id, 
                tenants: [], 
                residents: i === 1 ? [{ id: user.id, name: user.username, status: 'approved' }] : [],
                pinnedPosts: [],
                isPrivate: false,
                leaseStatus: 'available'
            }));
        }
        await Promise.all(floorPromises);

        const userDocRef = doc(db, 'users', user.id);
        const newBadges = [...userProfile.badges];
        if (!newBadges.includes('master-builder')) {
            newBadges.push('master-builder');
            try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch(e) {}
        }

        const updates: any = { badges: newBadges };

        // Handle unique ID: @name + 4-digits
        if (!userProfile.handle) {
            const baseName = (userProfile.name || 'Citizen').replace(/\s+/g, '').toLowerCase();
            const suffix = Math.floor(1000 + Math.random() * 9000);
            updates.handle = `@${baseName}${suffix}`;
            try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); } catch(e) {}
        }

        // If the user does not have a home, establish this as their home
        if (!userProfile.homeStructureId) {
            updates.homeStructureId = structRef.id;
            updates.homeFloorId = 1;
            updates.homeDistrictId = districtId;
            updates.homeCountyId = countyId;
            updates.homeVillageId = villageId;
            updates.homeDistrictName = path[0].label;
            updates.homeCountyName = path[1].label;
            updates.homeVillageName = path[2].label;
        }

        await updateDoc(userDocRef, updates);

        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
        setBuildModal(false);
        Alert.alert('Success!', 'Your building has been added to the map.');
    } catch (error: any) {
        Alert.alert('Building Failed', 'The system is having trouble adding your building. Please try again.');
    } finally {
        setIsBuilding(false);
    }
  };
  
  const handleRecoverLegacy = async () => {
    if (!user || level !== 3 || path.length < 3) {
        Alert.alert('Recovery Mode', 'Please navigate into a specific Village to recover buildings here.');
        return;
    }
    
    setIsRecovering(true);
    try {
        const villageId = path[2].id;
        const qLegacy = query(collection(db, 'structures'), where('ownerId', '==', user.id));
        const snap = await getDocs(qLegacy);
        
        const legacyDocs = snap.docs.filter(d => {
            const vid = d.data().villageId || '';
            return !vid.includes('district-');
        });

        if (legacyDocs.length === 0) {
            Alert.alert('Scanner', 'No legacy structures found.');
            return;
        }

        const recoveryPromises = legacyDocs.map(d => {
            return updateDoc(doc(db, 'structures', d.id), {
                villageId: villageId
            });
        });

        await Promise.all(recoveryPromises);
        Alert.alert('Success', `${legacyDocs.length} structures have been re-homed to this village!`);
        import('expo-haptics').then(H => H.notificationAsync(H.NotificationFeedbackType.Success));
    } catch (e: any) {
        console.error(e);
        Alert.alert('Error', 'Recovery failed.');
    } finally {
        setIsRecovering(false);
    }
  };

  const renderInteriorView = () => {
    if (!selectedStructure) return null;
    const floors = Array.from({ length: selectedStructure.floors }, (_, i) => i + 1).reverse();
    return (
      <Animated.View style={[styles.interiorContainer, { backgroundColor: theme.background }, animatedInteriorStyle]}>
        <View style={styles.interiorHeader}>
            <TouchableOpacity onPress={exitStructure} style={styles.backBtn}>
              <IconSymbol name="chevron.left" size={24} color={theme.primary} />
            </TouchableOpacity>
            <View>
                <Text style={[styles.interiorTitle, { color: theme.text }]}>{selectedStructure.name}</Text>
                <Text style={{ color: theme.textMuted, marginLeft: 10, fontSize: 12 }}>ID: {selectedStructure.id?.substring(0,8)}</Text>
            </View>
        </View>

        <ScrollView contentContainerStyle={styles.floorStack}>
          {floors.map(floorNum => (
            <TouchableOpacity 
                key={floorNum} 
                onPress={() => setActiveFloor(floorNum)}
                style={[styles.floorCard, { backgroundColor: theme.card, borderColor: theme.border }]}
            >
               <View style={[styles.floorIndicator, { backgroundColor: theme.primary }]}>
                  <Text style={{ color: theme.primaryText, fontWeight: 'bold' }}>{floorNum}</Text>
               </View>
               <View style={{ flex: 1, marginLeft: 15 }}>
                  <Text style={[styles.floorTitle, { color: theme.text }]}>Floor {floorNum}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                      {selectedStructure.ownerId === user?.id ? 'Owned by: You' : 'Private Property'}
                  </Text>
               </View>
               <IconSymbol name="paperplane.fill" size={20} color={theme.accent} />
            </TouchableOpacity>
          ))}
          <View style={[styles.bottomSpace, { height: 100 }]} />
        </ScrollView>

        {activeFloor !== null && (
            <View style={StyleSheet.absoluteFill}>
                <FloorModule 
                    structureId={selectedStructure.id} 
                    floorNumber={activeFloor} 
                    onClose={() => setActiveFloor(null)} 
                />
            </View>
        )}
      </Animated.View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <Animated.View style={[{ flex: 1 }, animatedMapStyle]}>
        <HeaderCard
           icon={level === 0 ? "earth" : level === 1 ? "city-variant" : level === 2 ? "home-group" : "home"}
           title={`${LEVELS[level].toUpperCase()} VIEW`}

           subtitle={
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.breadcrumbScroll} contentContainerStyle={{ alignItems: 'center', paddingVertical: 4 }}>
                {/* Root crumb hidden as requested: no REPUBLIC on location */}
                {path.length > 0 && path[0].label.toUpperCase() === 'REPUBLIC' ? null : (
                    <TouchableOpacity onPress={() => traverseBack(0)} style={[styles.crumbPill, level === 0 ? { backgroundColor: theme.primary } : { backgroundColor: 'transparent', borderColor: theme.border, borderWidth: 1 }]}>
                       <Text style={[styles.crumbText, { color: level === 0 ? theme.primaryText : theme.text }]}>OVERVIEW</Text>
                    </TouchableOpacity>
                )}
                {path.map((p, idx) => {
                   if (p.label.toUpperCase().includes('REPUBLIC')) return null;
                   return (
                     <View key={`crumb-${idx}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
                         <MaterialCommunityIcons name="chevron-right" size={16} color={theme.textMuted} style={{ marginHorizontal: 2 }} />
                         <TouchableOpacity onPress={() => traverseBack(idx + 1)} style={[styles.crumbPill, level === idx + 1 ? { backgroundColor: theme.primary } : { backgroundColor: 'transparent', borderColor: theme.border, borderWidth: 1 }]}>
                             <Text style={[styles.crumbText, { color: level === idx + 1 ? theme.primaryText : theme.text }]}>{p.label.toUpperCase()}</Text>
                         </TouchableOpacity>
                     </View>
                   );
                })}
            </ScrollView>
           }
        />

         {level === 3 && (
            <View style={{ gap: 8 }}>
                <View style={[styles.buildModeContainer, { backgroundColor: theme.feedProgress, borderColor: theme.border }]}>
                    <Text style={{fontWeight: '500', color: theme.text, flex: 1}}>
                        {isBuildMode ? 'Tap a plot to build.' : 'Turn on Build Mode to start building.'}
                    </Text>
                    <TouchableOpacity 
                        style={[styles.button, { padding: 8, marginVertical: 0, backgroundColor: isBuildMode ? theme.error : theme.primary }]} 
                        onPress={() => setIsBuildMode(!isBuildMode)}
                    >
                        <Text style={{ color: theme.primaryText, fontWeight: '600' }}>{isBuildMode ? 'X Exit' : 'Build Mode'}</Text>
                    </TouchableOpacity>
                </View>

                {legacyCount > 0 && (
                    <View style={[styles.buildModeContainer, { backgroundColor: theme.primary + '20', borderColor: theme.primary }]}>
                        <MaterialCommunityIcons name="broadcast" size={20} color={theme.primary} />
                        <Text style={{fontWeight: '700', color: theme.primary, flex: 1, marginLeft: 10}}>
                            {legacyCount} LOST STRUCTURES FOUND
                        </Text>
                        <TouchableOpacity 
                            style={[styles.button, { padding: 8, marginVertical: 0, backgroundColor: theme.primary }]} 
                            onPress={handleRecoverLegacy}
                            disabled={isRecovering}
                        >
                            <Text style={{ color: theme.primaryText, fontWeight: '700' }}>{isRecovering ? 'RESTORING...' : 'RETRIEVE ALL'}</Text>
                        </TouchableOpacity>
                    </View>
                )}
            </View>
        )}

        <View style={[styles.mapFrame, { backgroundColor: theme.mapFrame, borderColor: theme.border, borderWidth: 1 }]}>
            {/* HUD / IDENTIFICATION BADGE DECOMMISSIONED */}
            {loading ? (
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background }}>
                    <View style={{ marginBottom: 25 }}>
                         <ActivityIndicator size="large" color={theme.primary} />
                    </View>
                    <Text style={{ color: theme.primary, fontSize: 12, fontWeight: '900', letterSpacing: 4, marginBottom: 8 }}>REPUBLIC OS v1.0.4</Text>
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600', opacity: 0.8 }}>{bootingLevel}</Text>
                    <View style={{ width: '60%', height: 2, backgroundColor: theme.border, marginTop: 20, borderRadius: 1 }}>
                         <Animated.View style={{ height: '100%', backgroundColor: theme.primary, width: '40%' }} />
                    </View>
                </View>
            ) : (
                <InteractiveMapFrame ref={mapFrameRef}>
                    <Animated.View style={{ flex: 1, opacity: levelOpacity }}>
                        <HexMap 
                            hexes={hexes} 
                            onHexPress={handleHexPress} 
                            structures={structures}
                            isBuildMode={isBuildMode}
                            scale={level === 3 ? 1.5 : 1} 
                            level={level}
                        />
                    </Animated.View>
                </InteractiveMapFrame>
            )}

        </View>
      </Animated.View>

      {/* GLOBAL RETICLE OVERLAY DECOMMISSIONED */}

      {isInteriorView && renderInteriorView()}

      <Modal visible={buildModal} animationType="fade" transparent>
        <KeyboardAvoidingView 
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalOverlay}
        >
          <View style={[styles.modalContent, { 
              backgroundColor: theme.background,
              marginBottom: insets.bottom + 20,
              paddingBottom: 20
          }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Building Plan</Text>
            <View style={{ marginBottom: 15 }}>
                <Text style={{ color: theme.textMuted, fontSize: 12 }}>Plot: {selectedPlot?.q}, {selectedPlot?.r}</Text>
            </View>

            <Text style={[styles.label, { color: theme.text }]}>Structure Name</Text>
            <RNTextInput 
                style={{ backgroundColor: theme.card, color: theme.text, padding: 12, borderRadius: 12, marginBottom: 20, fontSize: 16, borderWidth: 1, borderColor: theme.border }}
                placeholder="Enter building name..."
                placeholderTextColor={theme.textMuted}
                value={buildName}
                onChangeText={setBuildName}
                maxLength={24}
            />
            
            <Text style={[styles.label, { color: theme.text }]}>Floors: {buildFloors}</Text>
            <View style={{flexDirection: 'row', gap: 10, marginBottom: 15}}>
                <TouchableOpacity style={[styles.smBtn, { backgroundColor: theme.card }]} onPress={() => setBuildFloors(Math.max(1, buildFloors-1))}><Text style={{fontWeight: 'bold', color: theme.text}}>-</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.smBtn, { backgroundColor: theme.card }]} onPress={() => setBuildFloors(Math.min(10, buildFloors+1))}><Text style={{fontWeight: 'bold', color: theme.text}}>+</Text></TouchableOpacity>
            </View>

            <Text style={[styles.label, { color: theme.text }]}>Shape: {buildShape}</Text>
            <View style={{flexDirection: 'row', gap: 5, marginBottom: 20, flexWrap: 'wrap'}}>
                {['Square', 'Rectangle', 'L-Shape', 'U-Shape'].map(s => (
                    <TouchableOpacity key={s} onPress={() => setBuildShape(s)}
                        style={[styles.shapeBtn, { backgroundColor: theme.background, borderColor: theme.border }, buildShape === s && { backgroundColor: theme.primary, borderColor: theme.primary }]}
                    >
                        <Text style={{color: buildShape === s ? theme.primaryText : theme.text, fontWeight: '500'}}>{s}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <TouchableOpacity 
                style={[styles.button, { backgroundColor: theme.primary, opacity: isBuilding ? 0.6 : 1 }]} 
                onPress={handleBuild}
                disabled={isBuilding}
            >
                {isBuilding ? (
                   <ActivityIndicator color={theme.primaryText} size="small" />
                ) : (
                   <Text style={[styles.buttonText, { color: theme.primaryText }]}>Build Now ({buildFloors} Floors)</Text>
                )}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.button, { backgroundColor: theme.card }]} onPress={() => setBuildModal(false)}>
                <Text style={{color: theme.text, fontWeight: 'bold'}}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={detailModal} animationType="slide" transparent>
        <View style={[styles.modalOverlay, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
            <View style={[styles.modalContent, { backgroundColor: theme.background, borderColor: theme.primary, borderWidth: 1, maxHeight: '90%' }]}>
                <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20}}>
                    <Text style={[styles.modalTitle, { color: theme.text }]}>{selectedStructure?.name}</Text>
                    <TouchableOpacity onPress={() => setDetailModal(false)}>
                        <Text style={{color: theme.error, fontWeight: 'bold'}}>Close</Text>
                    </TouchableOpacity>
                </View>
                
                <View style={[styles.detailCard, { borderLeftWidth: 4, borderLeftColor: theme.primary }]}>
                    <Text style={{color: theme.textMuted, fontSize: 12}}>DISTRICT, COUNTY, VILLAGE</Text>
                    <Text style={{color: theme.text, fontWeight: '600'}}>{formatLocation(path[0]?.label, path[1]?.label, path[2]?.label)}</Text>
                </View>

                {selectedStructure && (
                     <View style={{ marginTop: 10 }}>
                         <Text style={{ color: theme.textMuted, fontSize: 12, marginBottom: 10 }}>ARCHITECTURE PREVIEW</Text>
                         <BuildingGraphic 
                            structureId={selectedStructure.id} 
                            floorsCount={selectedStructure.floors} 
                            ownerId={selectedStructure.ownerId} 
                         />
                     </View>
                )}

                <TouchableOpacity 
                    style={[styles.button, { backgroundColor: theme.primary, marginTop: 20 }]} 
                    onPress={async () => {
                        if (!selectedStructure || !user) return;
                        
                        // Security Scan: Check Floor 1 (The lobby) for privacy/capacity
                        const floor1Ref = query(collection(db, `structures/${selectedStructure.id}/floors`), where('floorNumber', '==', 1));
                        const snap = await getDocs(floor1Ref);
                        
                        if (!snap.empty) {
                            const data = snap.docs[0].data();
                            const isOwner = selectedStructure.ownerId === user.id;
                            const isResident = data.residents?.some((r: any) => r.id === user.id && r.status === 'approved');
                            const isTenant = data.tenants?.some((t: any) => t.id === user.id);
                            const authorized = isOwner || isResident || isTenant;

                            if (data.isPrivate && !authorized) {
                                Alert.alert('Security Block', 'This building is currently set to PRIVATE. Only residents and verified tenants may enter.');
                                return;
                            }

                            if (data.maxCapacity && (data.activeOccupants?.length || 0) >= data.maxCapacity && !authorized) {
                                Alert.alert('Capacity Reached', `This building has reached its maximum occupancy of ${data.maxCapacity}.`);
                                return;
                            }
                        }

                        setDetailModal(false);
                        enterStructure();
                    }}
                >
                    <Text style={[styles.buttonText, { color: theme.primaryText }]}>Enter Structure Interior</Text>
                </TouchableOpacity>
            </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  breadcrumbScroll: { flexGrow: 0 },
  crumbPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  crumbText: { fontSize: 10, fontWeight: '800' },
  desc: { fontSize: 11, marginTop: 4, opacity: 0.7 },
  mapFrame: { flex: 1, marginHorizontal: 16, marginBottom: 16, borderRadius: 12, borderWidth: 0.2, overflow: 'hidden', position: 'relative' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 20 },
  modalContent: { padding: 20, borderRadius: 12 },
  modalTitle: { fontSize: 22, fontWeight: 'bold', marginBottom: 5 },
  button: { padding: 12, borderRadius: 8, marginVertical: 8, alignItems: 'center' },
  buttonText: { fontWeight: '600' },
  buildModeContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 16, marginBottom: 10, padding: 12, borderRadius: 8, borderWidth: 1 },
  label: { fontWeight: 'bold', marginBottom: 5, fontSize: 16 },
  smBtn: { padding: 10, borderRadius: 5, width: 40, alignItems: 'center' },
  shapeBtn: { padding: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 20 },
  detailCard: { padding: 15, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.03)', marginBottom: 10 },
  statBox: { flex: 1, padding: 15, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  interiorContainer: { ...StyleSheet.absoluteFillObject, zIndex: 100 },
  interiorHeader: { flexDirection: 'row', alignItems: 'center', paddingTop: 60, paddingHorizontal: 20, paddingBottom: 20 },
  backBtn: { padding: 10 },
  interiorTitle: { fontSize: 20, fontWeight: 'bold', marginLeft: 10 },
  floorStack: { padding: 20 },
  floorCard: { flexDirection: 'row', alignItems: 'center', padding: 20, borderRadius: 15, marginBottom: 15, borderWidth: 1 },
  floorIndicator: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  floorTitle: { fontSize: 18, fontWeight: 'bold' },
  bottomSpace: { height: 100 },
  idText: { fontSize: 10, fontWeight: '900', marginLeft: 6, letterSpacing: 1.5 },
  hudLayer: { ...StyleSheet.absoluteFillObject, zIndex: 99999, elevation: 10 },
  reticleContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  reticleRing: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, justifyContent: 'center', alignItems: 'center' },
  reticleDot: { width: 4, height: 4, borderRadius: 2 },
  idBadge: { position: 'absolute', top: 10, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 25, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 5 },
});
