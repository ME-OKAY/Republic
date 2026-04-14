import React, { useMemo, memo } from 'react';
import { Dimensions, View, StyleSheet } from 'react-native';
import { 
  Canvas, 
  Path, 
  Group, 
  Text as SkiaText, 
  Skia, 
  useFont,
  Rect as SkiaRect
} from '@shopify/react-native-skia';
import { useTheme } from '@/contexts/ThemeContext';
import { axialToPixel, pixelToAxial, getMapBounds, Axial } from '@/lib/mapUtils';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Text as RNText } from 'react-native';

const SQRT3 = Math.sqrt(3);

export interface Hex extends Axial {
  label: string;
  type?: 'Buildable' | 'Normal';
  id?: string;
  childCount?: number;
}

interface Props {
  hexes: Hex[]; 
  onHexPress: (h: Hex) => void; 
  structures?: any[]; 
  isBuildMode?: boolean; 
  scale?: number; 
  level?: number;
}

function HexMapComponent({ 
  hexes, 
  onHexPress, 
  structures = [], 
  isBuildMode = false, 
  scale = 1, 
  level = 0
}: Props) {
  const { theme } = useTheme();
  // 0. Robust Font Loading with System Fallback
  const robotoFont = useFont(require('../assets/fonts/Roboto.ttf'), 12);
  const robotoBold = useFont(require('../assets/fonts/Roboto.ttf'), 16);
  
  const font = useMemo(() => {
    if (robotoFont) return robotoFont;
    try {
      const tf = (Skia.Typeface as any).MakeDefault ? (Skia.Typeface as any).MakeDefault() : (Skia.Typeface as any).makeDefault ? (Skia.Typeface as any).makeDefault() : null;
      if (tf) return Skia.Font(tf, 12);
    } catch (e) {}
    return null;
  }, [robotoFont]);

  const boldFont = useMemo(() => {
    if (robotoBold) return robotoBold;
    try {
      const tf = (Skia.Typeface as any).MakeDefault ? (Skia.Typeface as any).MakeDefault() : (Skia.Typeface as any).makeDefault ? (Skia.Typeface as any).makeDefault() : null;
      if (tf) return Skia.Font(tf, 16);
    } catch (e) {}
    return null;
  }, [robotoBold]);

  // 1. Calculate layout using shared utilities
  const layout = useMemo(() => {
    // Estimate SIZE based on hex density and screen width
    const maxDist = Math.max(...hexes.map(h => Math.max(Math.abs(h.q), Math.abs(h.r))), 1);
    const windowWidth = Dimensions.get('window').width || 400;
    const SIZE = (windowWidth * 0.9 / (Math.max((maxDist * 2) + 1, 3) * SQRT3)) * scale;

    const bounds = getMapBounds(hexes, SIZE);
    return { ...bounds, SIZE };
  }, [hexes, scale]);

  const { SIZE, width, height, offsetX, offsetY } = layout;

  // 2. Pre-create the hex path for re-use
  const hexPath = useMemo(() => {
    const path = Skia.Path.Make();
    for (let i = 0; i < 6; i++) {
        const angle_deg = 60 * i - 30;
        const angle_rad = (Math.PI / 180) * angle_deg;
        const px = SIZE * Math.cos(angle_rad);
        const py = SIZE * Math.sin(angle_rad);
        if (i === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
    }
    path.close();
    return path;
  }, [SIZE]);

  // 3. Touch Handling (Coordinate Mapping)
  const tapGesture = Gesture.Tap()
    .runOnJS(true)
    .onEnd((event) => {
      // Convert canvas-relative touch to axial
      const tx = event.x - offsetX;
      const ty = event.y - offsetY;
      const axial = pixelToAxial(tx, ty, SIZE);
      
      // Find matching hex
      const hex = hexes.find(h => h.q === axial.q && h.r === axial.r);
      if (hex) {
        onHexPress(hex);
      }
    });

  // 4. LOD thresholds: Show names for Districts/Counties/Villages, but not individual Plots
  const showLabels = level < 3;
  const showDetailStructures = scale > 0.8;

  // 5. Structure Renderer
  const renderStructure = (struct: any) => {
    const s = SIZE * 0.7;
    const x = -s/2;
    const y = -s/2;
    const color = theme.primary;

    if (!showDetailStructures) {
        return <SkiaRect x={-s/4} y={-s/4} width={s/2} height={s/2} color={color} />;
    }

    switch (struct.shape) {
      case 'Rectangle':
        return <SkiaRect x={-s/4} y={y} width={s/2} height={s} color={color} />;
      case 'L-Shape':
        const lPath = Skia.Path.Make();
        lPath.moveTo(0, 0); lPath.lineTo(s/3, 0); lPath.lineTo(s/3, 2*s/3); lPath.lineTo(s, 2*s/3); lPath.lineTo(s, s); lPath.lineTo(0, s);
        lPath.close();
        return <Path path={lPath} color={color} transform={[{ translate: [x, y] }]} />;
      case 'U-Shape':
        const uPath = Skia.Path.Make();
        uPath.moveTo(0, 0); uPath.lineTo(s/3, 0); uPath.lineTo(s/3, 2*s/3); uPath.lineTo(2*s/3, 2*s/3); uPath.lineTo(2*s/3, 0); uPath.lineTo(s, 0); uPath.lineTo(s, s); uPath.lineTo(0, s); 
        uPath.close();
        return <Path path={uPath} color={color} transform={[{ translate: [x, y] }]} />;
      default:
        return <SkiaRect x={x} y={y} width={s} height={s} color={color} />;
    }
  };

  // 6. Pre-index structures for O(1) lookup
  const structureMap = useMemo(() => {
    const map = new Map<string, any>();
    structures.forEach(s => {
      map.set(`${s.q},${s.r}`, s);
    });
    return map;
  }, [structures]);

  return (
    <GestureDetector gesture={tapGesture}>
      <View style={{ width, height }}>
        <Canvas style={{ flex: 1 }}>
          {/* BASE MAP LAYER */}
          <Group transform={[{ translate: [offsetX, offsetY] }]}>
            {hexes.map((hex, idx) => {
              const pos = axialToPixel(hex.q, hex.r, SIZE);
              const struct = structureMap.get(`${hex.q},${hex.r}`);
              const isOccupied = !!struct;

              let fillColor = isOccupied ? theme.mapOccupied : theme.mapEmpty;
              let strokeColor = theme.mapStroke;
              let fOpac = 1;

              if (level === 3) {
                  if (isBuildMode) {
                      if (isOccupied) {
                          fillColor = theme.error;
                          fOpac = 0.5;
                      } else {
                          fillColor = theme.primary;
                          fOpac = 0.3;
                          strokeColor = theme.primary;
                      }
                  } else {
                      strokeColor = fillColor; 
                  }
              }

              return (
                <Group key={`skia-hex-${idx}`} transform={[{ translate: [pos.x, pos.y] }]}>
                  {/* Base Hex Shape */}
                  <Path path={hexPath} color={fillColor} style="fill" opacity={fOpac} />
                  
                  {/* Level of Detail: Only render borders at high zoom or specific levels */}
                  {showDetailStructures && strokeColor !== 'transparent' && strokeColor && (
                    <Path path={hexPath} color={strokeColor} style="stroke" strokeWidth={1} />
                  )}

                  {/* Level of Detail: Only render structures if zoomed in enough */}
                  {showDetailStructures && isOccupied && renderStructure(struct)}
                  
                  {/* Level of Detail: Capitol Icon */}
                  {showDetailStructures && !isOccupied && hex.label === 'Capitol' && (
                    <Group>
                       <SkiaRect x={-SIZE/4} y={-SIZE/4} width={SIZE/2} height={SIZE/2} color={theme.accent} />
                       <SkiaRect x={-1} y={-SIZE*0.4} width={2} height={SIZE*0.3} color={theme.text} />
                    </Group>
                  )}
                </Group>
              );
            })}
          </Group>
        </Canvas>

        {/* NATIVE OVERLAY FOR LABELS (Guaranteed Visibility) */}
        {showLabels && (
          <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' } as any]}>
             {hexes.map((hex, idx) => {
               if (hex.id?.includes('plot')) return null;
               const pos = axialToPixel(hex.q, hex.r, SIZE);
               const labelStr = hex.label.toUpperCase();
               
               return (
                  <View 
                    key={`native-hex-label-${idx}`}
                    style={{
                      position: 'absolute',
                      left: pos.x + offsetX - (SIZE * 0.4),
                      top: pos.y + offsetY - 10,
                      width: SIZE * 0.8,
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    <View style={{
                        backgroundColor: 'rgba(0,0,0,0.6)',
                        paddingHorizontal: 3,
                        paddingVertical: 0.5,
                        borderRadius: 3,
                        borderWidth: 0.5,
                        borderColor: 'rgba(255,255,255,0.2)'
                    }}>
                        <RNText style={{ 
                            color: '#FFFFFF', 
                            fontSize: 7, 
                            fontWeight: '900', 
                            textAlign: 'center',
                            letterSpacing: 0
                        }}>
                            {labelStr}
                        </RNText>
                    </View>
                 </View>
               );
             })}
          </View>
        )}
      </View>
    </GestureDetector>
  );
}

export const HexMap = memo(HexMapComponent, (prev, next) => {
    // Only re-render if the core map data changes. 
    // Ignore small scale changes if they don't cross LOD thresholds.
    return (
        prev.hexes === next.hexes &&
        prev.structures === next.structures &&
        prev.isBuildMode === next.isBuildMode &&
        prev.level === next.level &&
        prev.scale === next.scale
    );
});
