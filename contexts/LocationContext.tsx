import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';

export type ScoutPathItem = {
    id: string;
    label: string;
    level: number;
};

export type ScoutLocation = {
    q: number;
    r: number;
};

interface LocationContextType {
    scoutLocation: ScoutLocation;
    scoutPath: ScoutPathItem[];
    scoutLevel: number;
    setScoutLocation: (loc: ScoutLocation) => void;
    setScoutPath: (path: ScoutPathItem[]) => void;
    setScoutLevel: (lv: number) => void;
    preloadedDistricts: any[];
    isPreloading: boolean;
}

const LocationContext = createContext<LocationContextType | undefined>(undefined);

export function LocationProvider({ children }: { children: ReactNode }) {
    const [scoutLocation, setScoutLocation] = useState<ScoutLocation>({ q: 0, r: 0 });
    const [scoutPath, setScoutPath] = useState<ScoutPathItem[]>([]);
    const [scoutLevel, setScoutLevel] = useState<number>(0);
    const [preloadedDistricts, setPreloadedDistricts] = useState<any[]>([]);
    const [isPreloading, setIsPreloading] = useState(true);

    // Preload Map Data (Districts) on App Start
    useEffect(() => {
        const q = query(collection(db, 'districts'));
        const unsub = onSnapshot(q, (snap) => {
            const docs = snap.docs.map(d => ({ ...d.data(), id: d.id }));
            setPreloadedDistricts(docs);
            setIsPreloading(false);
        });
        return () => unsub();
    }, []);

    return (
        <LocationContext.Provider value={{ 
            scoutLocation, 
            scoutPath, 
            scoutLevel, 
            setScoutLocation, 
            setScoutPath, 
            setScoutLevel,
            preloadedDistricts,
            isPreloading
        }}>
            {children}
        </LocationContext.Provider>
    );
}

export function useLocation() {
    const context = useContext(LocationContext);
    if (context === undefined) {
        throw new Error('useLocation must be used within a LocationProvider');
    }
    return context;
}
