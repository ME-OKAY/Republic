import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView, ActivityIndicator, Alert, useWindowDimensions, TextInput as RNTextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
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
    collection,
    query,
    where,
    onSnapshot,
    doc,
    addDoc,
    updateDoc,
    getDocs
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
    axialToPixel,
    getMapBounds 
} from '@/lib/mapUtils';
import { HeaderCard } from '@/components/ui/HeaderCard';
import { BuildingGraphic } from '@/components/BuildingGraphic';

const LEVELS = ['Republic', 'District', 'County', 'Village'];

export default function MapScreen() {
  const [level, setLevel] = useState(0);
  const [path, setPath] = useState<{id: string, label: string}[]>([]);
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
  const [buildLength, setBuildLength] = useState(50);
  const [buildWidth, setBuildWidth] = useState(50);
  const [detailModal, setDetailModal] = useState(false);
  const [selectedStructure, setSelectedStructure] = useState<any>(null);
  const [isInteriorView, setIsInteriorView] = useState(false);
  const [activeFloor, setActiveFloor] = useState<number | null>(null);
  const [bootingLevel, setBootingLevel] = useState('Initializing...');
  const mapRotation = useSharedValue(0);
  const [mapRotationJS, setMapRotationJS] = useState(0);
  const mapFrameRef = useRef<any>(null);
  const hexMapRef = useRef<any>(null);
  const [buildColor, setBuildColor] = useState('white');
  const { width: screenW, height: screenH } = useWindowDimensions();

  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const mapScale = useSharedValue(1);
  const mapOpacity = useSharedValue(1);
  const interiorOpacity = useSharedValue(0);
  const levelOpacity = useSharedValue(1);
  
  const { 
    setScoutLevel,
    setScoutPath,
  } = useLocation();

  const [userProfile, setUserProfile] = useState<any>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const { user } = useAuth();
  
  const params = useLocalSearchParams();

  // Auto-navigate to target village if params dictate
  useEffect(() => {
     if (params.targetVillageId && params.targetDistrictId && params.targetCountyId) {
         setPath([
             { id: params.targetDistrictId as string, label: params.targetDistrictName as string },
             { id: params.targetCountyId as string, label: params.targetCountyName as string },
             { id: params.targetVillageId as string, label: params.targetVillageName as string }
         ]);
         setLevel(3);
         setTimeout(() => {
             mapFrameRef.current?.resetCamera(false);
         }, 100);
     }
  }, [params.targetVillageId, params.targetDistrictId, params.targetCountyId]);

  const animatedMapStyle = useAnimatedStyle(() => ({
    opacity: mapOpacity.value,
  }));

  const animatedInteriorStyle = useAnimatedStyle(() => ({
    opacity: interiorOpacity.value,
    transform: [{ translateY: interpolate(interiorOpacity.value, [0, 1], [50, 0]) }]
  }));

  const animatedLevelStyle = useAnimatedStyle(() => ({
    opacity: levelOpacity.value,
  }));

  const enterStructure = () => {
    mapScale.value = withTiming(3);
    mapOpacity.value = withTiming(0);
    interiorOpacity.value = withTiming(1);
    setIsInteriorView(true);
  };

  const exitStructure = () => {
    mapScale.value = withTiming(1);
    mapOpacity.value = withTiming(1);
    interiorOpacity.value = withTiming(0);
    setIsInteriorView(false);
  };

  const renderInteriorView = () => {
    if (!selectedStructure || activeFloor === null) return null;
    return (
        <Animated.View style={[styles.interiorContainer, animatedInteriorStyle, { backgroundColor: theme.background }]}>
            <FloorModule
                structureId={selectedStructure.id}
                floorNumber={activeFloor}
                onClose={exitStructure}
            />
        </Animated.View>
    );
  };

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

  useEffect(() => {
    if (!user) return;
    const userRef = doc(db, 'users', user.id);
    const qLegacy = query(collection(db, 'structures'), where('ownerId', '==', user.id));
    const unsubLegacy = onSnapshot(qLegacy, (snap) => {
        const legacy = snap.docs.filter(d => !(d.data().villageId || '').includes('district-'));
        setLegacyCount(legacy.length);
    });

    const unsub = onSnapshot(userRef, (snap) => {
      if (snap.exists()) setUserProfile({ ...snap.data(), id: snap.id });
    });
    return () => { unsub(); unsubLegacy(); };
  }, [user]);

  useEffect(() => {
    setLoading(false);
    levelOpacity.value = 1;
  }, [level, path]);

  const hexes = useMemo(() => {
    let count = 26; // 26 districts (asymmetrical but correctly anchored)
    if (level === 1) count = 37; // 3 perfect rings
    if (level === 2) count = 61; // 4 perfect rings
    if (level === 3) count = 217; // 8 perfect rings

    const coords = getRings(count);
    const parentId = path.length > 0 ? path[path.length - 1].id : 'republic';

    return coords.map((c, i) => {
        const id = `${parentId}/${(LEVELS[level + 1] || 'plot').toLowerCase()}-${c.q},${c.r}`;
        let label = level === 0 ? String.fromCharCode(65 + i) : `${i + 1}`;
        return { id, q: c.q, r: c.r, label, type: level === 3 ? 'Buildable' : 'Normal' } as Hex;
    });
  }, [level, path]);

  const mapLayout = useMemo(() => {
    const is3D = level === 3;
    const tilt = is3D ? 0.6 : 1;
    const baseScale = is3D ? 1.5 : 1;
    const SIZE = is3D ? 45 : 18;
    
    const bounds = getMapBounds(hexes, SIZE, 4);
    const width = bounds.width;
    const height = bounds.height;
    const offsetX = bounds.offsetX;
    const offsetY = bounds.offsetY;

    const visualWidth = width * baseScale;
    const visualHeight = height * baseScale * tilt;
    const visualOriginX = offsetX * baseScale;
    const visualOriginY = offsetY * baseScale * tilt;

    return { is3D, tilt, baseScale, SIZE, width, height, offsetX, offsetY, visualWidth, visualHeight, visualOriginX, visualOriginY };
  }, [level, hexes]);

  const handleHexPress = async (hex: Hex) => {
    if (level < 3) {
      const category = level === 0 ? "DISTRICT" : level === 1 ? "COUNTY" : "VILLAGE";
      const newPath = [...path, { id: hex.id || 'unknown', label: `${category} ${hex.label}`.toUpperCase() }];
      setPath(newPath);
      setLevel(level + 1);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else {
      const struct = structures.find(s => s.q === hex.q && s.r === hex.r);
      if (isBuildMode && !struct) {
        // ── Building limit: max 6 per user ───────────────────────────────
        const myBuildCount = structures.filter(s => s.ownerId === user?.id).length;
        if (myBuildCount >= 6) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          Alert.alert(
            'Building Limit Reached',
            `You have already built ${myBuildCount} buildings. The maximum is 6 structures per citizen. Demolish an existing building in Creations to free up a slot.`,
            [{ text: 'OK', style: 'cancel' }]
          );
          return;
        }
        setSelectedPlot(hex);
        setBuildModal(true);
      } else if (struct) {
        setSelectedStructure(struct);
        setDetailModal(true);
      }
    }
  };

  const traverseBack = (idx: number) => {
    setLevel(idx);
    setPath(path.slice(0, idx));
    if (idx < 3) setIsBuildMode(false);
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
            color: buildColor,
            // Default dimensions — builder no longer sets these  
            length: 60, width: 60,
            height: buildFloors,
            q: selectedPlot.q, r: selectedPlot.r,
            districtId, countyId, villageId,
            districtName: path[0].label, countyName: path[1].label, villageName: path[2].label,
            ownerId: user.id, isPrivate: false, createdAt: new Date().toISOString()
        };
        const structRef = await addDoc(collection(db, 'structures'), newStructure);
        for (let i = 1; i <= newStructure.floors; i++) {
            await addDoc(collection(db, `structures/${structRef.id}/floors`), {
                floorNumber: i, chat: [], content: '', ownerId: user.id, tenants: [],
                residents: i === 1 ? [{ id: user.id, name: user.username, status: 'approved' }] : [],
                pinnedPosts: [], isPrivate: false, leaseStatus: 'available'
            });
        }
        const updates: any = {};
        if (!userProfile.homeStructureId) {
            updates.homeStructureId = structRef.id; updates.homeFloorId = 1;
            updates.homeDistrictId = districtId; updates.homeCountyId = countyId; updates.homeVillageId = villageId;
            updates.homeDistrictName = path[0].label; updates.homeCountyName = path[1].label; updates.homeVillageName = path[2].label;
        }
        await updateDoc(doc(db, 'users', user.id), updates);
        setBuildModal(false);
        Alert.alert('Success!', 'Building added.');
    } catch (error) { Alert.alert('Error', 'Failed to build.'); } finally { setIsBuilding(false); }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <Animated.View style={[{ flex: 1 }, animatedMapStyle]}>
        <HeaderCard
           icon={isBuildMode ? "tools" : level === 0 ? "earth" : level === 1 ? "city-variant" : level === 2 ? "home-group" : "home"}
           title={isBuildMode ? "BUILD MODE" : `${LEVELS[level].toUpperCase()} VIEW`}
           subtitle={
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.breadcrumbScroll}>
                {path.length > 0 && <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); traverseBack(0); }} style={[styles.crumbPill, { backgroundColor: theme.primary + '30' }]}><Text style={[styles.crumbText, {color: theme.text}]}>OVERVIEW</Text></TouchableOpacity>}
                {path.map((p, idx) => (
                    <View key={idx} style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <MaterialCommunityIcons name="chevron-right" size={16} color={theme.textMuted} />
                        <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); traverseBack(idx + 1); }} style={[styles.crumbPill, { backgroundColor: level === idx + 1 ? theme.primary : theme.card }]}><Text style={[styles.crumbText, {color: level === idx + 1 ? theme.primaryText : theme.text}]}>{p.label.toUpperCase()}</Text></TouchableOpacity>
                    </View>
                ))}
            </ScrollView>
           }
        />

         {level === 3 && (
            <View style={styles.buildControls}>
                <TouchableOpacity style={[styles.button, { backgroundColor: isBuildMode ? theme.error : theme.primary, flexDirection: 'row', justifyContent: 'center' }]} onPress={() => { 
                    if (!user) {
                        Alert.alert('Offline', 'You must be online and signed in to access Build Mode.');
                        return;
                    }
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); 
                    setIsBuildMode(!isBuildMode); 
                }}>
                    <MaterialCommunityIcons name={isBuildMode ? "close" : "hammer-wrench"} size={16} color={theme.primaryText} style={{ marginRight: 8 }} />
                    <Text style={{ color: theme.primaryText, fontWeight: 'bold' }}>{isBuildMode ? 'EXIT BUILD MODE' : 'ENTER BUILD MODE'}</Text>
                </TouchableOpacity>
            </View>
        )}

        <View style={[styles.mapFrame, { backgroundColor: isBuildMode ? '#011627' : '#0B2038', borderColor: isBuildMode ? '#48CAE4' : theme.border, borderWidth: isBuildMode ? 2 : 1 }]}>
            {/* Tactical Sector Badge */}
            <View style={[styles.sectorBadge, { backgroundColor: theme.glassBackground || 'rgba(0,0,0,0.5)', borderColor: theme.border }]}>
                <Text style={{ color: theme.text, fontSize: 9, fontWeight: '900', letterSpacing: 1 }}>{path.length > 0 ? path[path.length - 1].label.toUpperCase() : 'REPUBLIC'} {"//"} LVL {level}</Text>
            </View>

            <InteractiveMapFrame ref={mapFrameRef} enableRotation={level === 3} rotationShared={mapRotation} onRotate={(r) => { setMapRotationJS(r); }} onTap={(x, y) => hexMapRef.current?.resolveTap(x, y)} layout={mapLayout}>
                <HexMap ref={hexMapRef} hexes={hexes} onHexPress={handleHexPress} structures={structures} isBuildMode={isBuildMode} scale={level === 3 ? 1.5 : 1} level={level} mapRotation={mapRotation} mapRotationJS={mapRotationJS} structuralScale={mapScale} layout={mapLayout} />
            </InteractiveMapFrame>
        </View>
      </Animated.View>

      {isInteriorView && renderInteriorView()}

        <Modal visible={buildModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.background }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Construction</Text>
            
            {/* Building Name */}
            <RNTextInput
              style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border, marginBottom: 16 }]}
              placeholder="Structure Name"
              placeholderTextColor={theme.textMuted}
              value={buildName}
              onChangeText={setBuildName}
            />

            {/* Floors */}
            <Text style={{color: theme.text, fontWeight: 'bold', marginBottom: 8}}>Floors: {buildFloors} / 10</Text>
            <View style={{flexDirection: 'row', alignItems: 'center', marginBottom: 16}}>
                <TouchableOpacity onPress={() => setBuildFloors(Math.max(1, buildFloors - 1))} style={styles.stepBtn}>
                    <Text style={{color: theme.text, fontWeight: 'bold', fontSize: 18}}>-</Text>
                </TouchableOpacity>
                <View style={{flex: 1, height: 6, backgroundColor: theme.border, marginHorizontal: 12, borderRadius: 3, overflow: 'hidden'}}>
                   <View style={{width: `${(buildFloors / 10) * 100}%`, height: '100%', backgroundColor: theme.primary}} />
                </View>
                <TouchableOpacity onPress={() => setBuildFloors(Math.min(10, buildFloors + 1))} style={styles.stepBtn}>
                    <Text style={{color: theme.text, fontWeight: 'bold', fontSize: 18}}>+</Text>
                </TouchableOpacity>
            </View>

            {/* Building Colour */}
            <Text style={{color: theme.text, fontWeight: 'bold', marginBottom: 10}}>Building Colour</Text>
            <View style={{flexDirection: 'row', gap: 10, marginBottom: 16}}>
              {[
                { key: 'white',    hex: '#F5F5F5', label: 'White'    },
                { key: 'black',    hex: '#1A1A1A', label: 'Black'    },
                { key: 'brown',    hex: '#6D4C41', label: 'Brown'    },
                { key: 'brickred', hex: '#8B2500', label: 'Brick Red'},
              ].map(c => (
                <TouchableOpacity
                  key={c.key}
                  onPress={() => setBuildColor(c.key)}
                  style={[styles.colorSwatch,
                    { backgroundColor: c.hex,
                      borderWidth: buildColor === c.key ? 3 : 1,
                      borderColor: buildColor === c.key ? theme.primary : theme.border }
                  ]}
                >
                  <Text style={{ fontSize: 8, color: c.key === 'white' ? '#333' : '#fff', textAlign: 'center', fontWeight: '700' }}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Base Shape */}
            <Text style={{color: theme.text, fontWeight: 'bold', marginBottom: 10}}>Base Shape</Text>
            <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24}}>
                {['Square', 'U Shape', 'Circle', 'L Shape'].map(shape => (
                    <TouchableOpacity 
                        key={shape}
                        onPress={() => setBuildShape(shape)}
                        style={{
                            paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
                            backgroundColor: buildShape === shape ? theme.primary : theme.card,
                            borderWidth: 1, borderColor: buildShape === shape ? theme.primary : theme.border
                        }}
                    >
                        <Text style={{color: buildShape === shape ? theme.primaryText : theme.text, fontSize: 12, fontWeight: 'bold'}}>{shape}</Text>
                    </TouchableOpacity>
                ))}
            </View>

            <TouchableOpacity style={[styles.button, { backgroundColor: theme.primary, marginBottom: 10 }]} onPress={handleBuild} disabled={isBuilding}>
                <Text style={{ color: theme.primaryText, fontWeight: 'bold' }}>{isBuilding ? 'Building…' : 'Begin Construction'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setBuildModal(false)}><Text style={{ color: theme.text, textAlign: 'center' }}>Cancel</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── Building Detail / Floor Picker ──────────────────────────────────── */}
      <Modal visible={detailModal} animationType="slide" transparent onRequestClose={() => setDetailModal(false)}>
        <View style={styles.sheetOverlay}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setDetailModal(false)} />
          <View style={[styles.bottomSheet, { backgroundColor: theme.background }]}>

            {/* Handle pill */}
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />

            {/* Building header */}
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sheetTitle, { color: theme.text }]} numberOfLines={1}>
                  {selectedStructure?.name || 'Structure'}
                </Text>
                <Text style={[styles.sheetSub, { color: theme.textMuted }]}>
                  {formatLocation(path[0]?.label, path[1]?.label, path[2]?.label)}
                </Text>
                <Text style={[styles.sheetSub, { color: theme.textMuted }]}>
                  {selectedStructure?.floors || 1} floors  •  {(selectedStructure?.shape || 'Square').toUpperCase()}
                </Text>
              </View>
              {/* Colour badge */}
              <View style={[styles.colorDot, {
                backgroundColor: {
                  white:    '#F0EDE8', black: '#1C1C1E',
                  brown:    '#6D4C41', brickred: '#8B2500',
                }[selectedStructure?.color as string] ?? '#F0EDE8',
                borderColor: theme.border,
              }]} />
            </View>

            <Text style={[styles.sheetSectionLabel, { color: theme.textMuted }]}>SELECT A FLOOR TO ENTER</Text>

            {/* Floor list */}
            <ScrollView
              style={{ maxHeight: 320 }}
              contentContainerStyle={{ paddingBottom: 12 }}
              showsVerticalScrollIndicator={false}
            >
              {Array.from({ length: selectedStructure?.floors || 1 }, (_, i) => {
                const floorNum = (selectedStructure?.floors || 1) - i; // top floor first
                const isGround    = floorNum === 1;
                const isPenthouse = floorNum === selectedStructure?.floors && (selectedStructure?.floors || 1) > 1;
                const floorLabel  = isPenthouse ? 'Penthouse' : isGround ? 'Ground Floor' : `Floor ${floorNum}`;
                const floorIcon   = isPenthouse ? '🏙️' : isGround ? '🏪' : '🏠';
                return (
                  <TouchableOpacity
                    key={floorNum}
                    style={[styles.floorRow, {
                      backgroundColor: theme.card,
                      borderColor: theme.border,
                    }]}
                    onPress={() => {
                      setActiveFloor(floorNum);
                      setDetailModal(false);
                      enterStructure();
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    }}
                  >
                    {/* Floor number bubble */}
                    <View style={[styles.floorNumBubble, { backgroundColor: theme.primary + '25' }]}>
                      <Text style={[styles.floorNumText, { color: theme.primary }]}>{floorNum}</Text>
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={[styles.floorName, { color: theme.text }]}>{floorIcon}  {floorLabel}</Text>
                    </View>
                    {/* Chevron */}
                    <MaterialCommunityIcons name="chevron-right" size={20} color={theme.textMuted} />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={[styles.sheetCancelBtn, { borderColor: theme.border }]}
              onPress={() => setDetailModal(false)}
            >
              <Text style={{ color: theme.textMuted, fontWeight: '600', fontSize: 14 }}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container:          { flex: 1 },
  breadcrumbScroll:   { flexGrow: 0, paddingVertical: 10, paddingHorizontal: 15 },
  crumbPill:          { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 16 },
  crumbText:          { fontSize: 10, fontWeight: 'bold' },
  mapFrame:           { flex: 1, margin: 16, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  sectorBadge:        { position: 'absolute', top: 12, left: 16, zIndex: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
  modalOverlay:       { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalContent:       { padding: 20, borderRadius: 12 },
  modalTitle:         { fontSize: 20, fontWeight: 'bold', marginBottom: 15 },
  input:              { padding: 12, borderRadius: 8, borderWidth: 1, marginBottom: 15 },
  button:             { padding: 12, borderRadius: 8, alignItems: 'center', marginVertical: 10 },
  buildControls:      { paddingHorizontal: 16, paddingBottom: 10 },
  interiorContainer:  { ...StyleSheet.absoluteFillObject, zIndex: 100 },
  interiorHeader:     { flexDirection: 'row', alignItems: 'center', paddingTop: 60, paddingHorizontal: 20 },
  backBtn:            { padding: 10 },
  interiorTitle:      { fontSize: 20, fontWeight: 'bold', marginLeft: 10 },
  floorStack:         { padding: 20 },
  floorCard:          { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 12, marginBottom: 10, borderWidth: 1 },
  floorIndicator:     { width: 30, height: 30, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
  floorTitle:         { fontSize: 16, fontWeight: 'bold' },
  stepBtn:            { paddingVertical: 8, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)' },
  colorSwatch:        { flex: 1, height: 48, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },

  // ── Bottom sheet (floor picker) ─────────────────────────────────────────────
  sheetOverlay:       { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  bottomSheet:        { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingBottom: 36, paddingTop: 12, elevation: 24, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 24 },
  sheetHandle:        { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  sheetHeader:        { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  sheetTitle:         { fontSize: 20, fontWeight: '800', letterSpacing: 0.2 },
  sheetSub:           { fontSize: 12, marginTop: 2, fontWeight: '500' },
  sheetSectionLabel:  { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 10 },
  colorDot:           { width: 36, height: 36, borderRadius: 18, borderWidth: 2, marginLeft: 12 },
  floorRow:           { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 8 },
  floorNumBubble:     { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  floorNumText:       { fontWeight: '800', fontSize: 16 },
  floorName:          { fontSize: 14, fontWeight: '600' },
  sheetCancelBtn:     { marginTop: 8, paddingVertical: 14, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
});

