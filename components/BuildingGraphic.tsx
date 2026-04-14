import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, doc } from 'firebase/firestore';

interface BuildingGraphicProps {
    structureId: string;
    floorsCount: number;
    ownerId: string;
    onFloorPress?: (floorNumber: number) => void;
}

export function BuildingGraphic({ structureId, floorsCount, ownerId, onFloorPress }: BuildingGraphicProps) {
    const { theme } = useTheme();
    const { user: authUser } = useAuth();
    const [floorsData, setFloorsData] = useState<any[]>([]);
    const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());

    useEffect(() => {
        // Fetch floors to get tenants
        const qFloors = query(collection(db, `structures/${structureId}/floors`));
        const unsubFloors = onSnapshot(qFloors, (snap) => {
            const data = snap.docs.map(d => ({ ...d.data(), id: d.id })) as {id: string, floorNumber: number, tenants: string[]}[];
            
            // Reconstruct the array to strictly match floor numbers because docs might be mixed order
            const sortedFloors = [...data].sort((a, b) => b.floorNumber - a.floorNumber);
            setFloorsData(sortedFloors);
        });

        return () => unsubFloors();
    }, [structureId]);

    useEffect(() => {
        if (!ownerId && floorsData.length === 0) return;

        // Collect all distinct user IDs that are part of this building
        const relevantUserIds = new Set<string>();
        if (ownerId) relevantUserIds.add(ownerId);
        
        floorsData.forEach(f => {
            if (f.tenants) {
                f.tenants.forEach((t: string) => relevantUserIds.add(t));
            }
        });

        // Setup individual listeners (or a grouped listener) for these users
        // Note: For large buildings this could mean multiple listeners, but it scopes tightly.
        const unsubs = Array.from(relevantUserIds).map(uid => {
            return onSnapshot(doc(db, 'users', uid), (snap) => {
                const u = snap.data();
                setOnlineUsers(prev => {
                    const next = new Set(prev);
                    if (u?.isOnline) {
                        next.add(uid);
                    } else {
                        next.delete(uid);
                    }
                    return next;
                });
            });
        });

        return () => {
            unsubs.forEach(unsub => unsub());
        };
    }, [ownerId, floorsData]);

    // Construct the visual array of floors (Highest to Lowest)
    // If floorsData is empty or loading, fallback to dummy numerical stack
    const visualFloors = Array.from({ length: floorsCount }, (_, i) => floorsCount - i);

    const isFloorLit = (floorNumber: number) => {
        // Find if any tenant of this floor or the owner is in onlineUsers
        const floorObj = floorsData.find(f => f.floorNumber === floorNumber);
        if (!floorObj) {
            // If data is still loading, just check owner
            return onlineUsers.has(ownerId);
        }
        
        if (onlineUsers.has(ownerId)) return true;
        
        if (floorObj.tenants) {
            for (const t of floorObj.tenants) {
                if (onlineUsers.has(t)) return true;
            }
        }
        return false;
    };

    return (
        <View style={styles.container}>
            <View style={[styles.sky, { backgroundColor: theme.background }]}>
                <ScrollView contentContainerStyle={styles.buildingContainer} showsVerticalScrollIndicator={false}>
                    
                    {/* Roof */}
                    <View style={styles.roofContainer}>
                         <View style={[styles.antennaLine, { backgroundColor: theme.text }]} />
                         <View style={[styles.antennaTip, { backgroundColor: theme.error }]} />
                         <View style={[styles.roofSlab, { backgroundColor: theme.card, borderColor: theme.border }]} />
                    </View>

                    {/* Floors Stack */}
                    {visualFloors.map((floorNum) => {
                        const lit = isFloorLit(floorNum);
                        
                        const handleFloorPress = () => {
                            if (!onFloorPress) return;
                            const floorObj = floorsData.find(f => f.floorNumber === floorNum);
                            
                            const isAuthorized = authUser && (ownerId === authUser.id || floorObj?.tenants?.includes(authUser.id));
                            if (floorObj?.isPrivate && !isAuthorized) {
                                Alert.alert('Access Denied', 'This floor is set to private by the occupant.');
                                return;
                            }
                             
                            const activeCount = floorObj?.activeOccupants?.length || 0;
                            const limit = floorObj?.maxCapacity;
                             
                            if (limit && limit > 0 && activeCount >= limit && !isAuthorized) {
                                Alert.alert('Floor Full', 'The floor is at capacity and maybe you can pass by later.');
                                return;
                            }
                             
                            onFloorPress(floorNum);
                        };

                        return (
                            <TouchableOpacity 
                                key={`floor-${floorNum}`} 
                                style={[styles.floorBlock, { backgroundColor: theme.card, borderColor: theme.border }]}
                                activeOpacity={onFloorPress ? 0.7 : 1}
                                onPress={handleFloorPress}
                            >
                                {/* Floor Label */}
                                <Text style={[styles.floorLabel, { color: theme.textMuted }]}>{floorNum}</Text>

                                {/* Window & Balcony */}
                                <View style={styles.facade}>
                                    {/* Sub-windows grid */}
                                    <View style={[styles.windowGlass, { backgroundColor: lit ? '#FF9F0A' : '#1A1A1A', borderColor: theme.border }]}>
                                        <View style={[styles.windowMullion, { backgroundColor: theme.border }]} />
                                        <View style={[styles.windowTransom, { backgroundColor: theme.border }]} />
                                    </View>
                                    
                                    {/* Balcony Railing */}
                                    <View style={[styles.balcony, { borderTopColor: theme.border }]} />
                                </View>
                            </TouchableOpacity>
                        );
                    })}

                    {/* Ground */}
                    <View style={[styles.groundBase, { backgroundColor: theme.primary }]} />
                </ScrollView>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        width: '100%',
        maxHeight: 400, // Maximum height restriction for modals
        minHeight: 250,
        borderRadius: 16,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'rgba(0,0,0,0.1)'
    },
    sky: {
        flex: 1,
    },
    buildingContainer: {
        alignItems: 'center',
        paddingVertical: 20,
    },
    // Roof styling
    roofContainer: {
        alignItems: 'center',
    },
    antennaLine: {
        width: 2,
        height: 30,
    },
    antennaTip: {
        width: 6,
        height: 6,
        borderRadius: 3,
        marginTop: -34,
        marginBottom: 28,
    },
    roofSlab: {
        width: 140,
        height: 10,
        borderTopLeftRadius: 5,
        borderTopRightRadius: 5,
        borderWidth: 1,
        borderBottomWidth: 0,
    },
    // Floor styling
    floorBlock: {
        width: 160,
        height: 60,
        borderWidth: 1,
        borderBottomWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative'
    },
    // Label
    floorLabel: {
        position: 'absolute',
        left: 10,
        fontSize: 10,
        fontWeight: '900',
    },
    // Visual Window
    facade: {
        width: 60,
        height: '100%',
        alignItems: 'center',
        justifyContent: 'flex-end',
    },
    windowGlass: {
        width: 40,
        height: 34,
        borderWidth: 2,
        marginBottom: 0,
        borderRadius: 2,
        position: 'relative',
        overflow: 'hidden'
    },
    windowMullion: { // Vertical division
        position: 'absolute',
        left: '48%',
        width: 2,
        height: '100%'
    },
    windowTransom: { // Horizontal division
        position: 'absolute',
        top: '48%',
        height: 2,
        width: '100%'
    },
    balcony: {
        width: 70,
        height: 8,
        borderTopWidth: 2,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: 'transparent',
    },
    // Base Floor
    groundBase: {
        width: 200,
        height: 15,
        borderTopLeftRadius: 4,
        borderTopRightRadius: 4,
    }
});
