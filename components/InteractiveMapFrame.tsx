import React, { useImperativeHandle, forwardRef, useCallback } from 'react';
import { StyleSheet, View, LayoutChangeEvent } from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  withSpring,
  withDecay,
  cancelAnimation,
  runOnJS,
  SharedValue,
} from 'react-native-reanimated';
import { createContext } from 'react';
import * as Haptics from 'expo-haptics';

export const MapGestureContext = createContext<{
  tx: SharedValue<number>;
  ty: SharedValue<number>;
  scale: SharedValue<number>;
  rotation: SharedValue<number>;
} | null>(null);

const MIN_SCALE = 0.08; // Low enough for 217-hex village grid to fit on screen
const MAX_SCALE = 14;
const SPRING = { damping: 30, stiffness: 240, mass: 0.6 };

interface Props {
  children: React.ReactNode;
  onRotate?: (angle: number) => void;
  rotationShared?: SharedValue<number>;
  enableRotation?: boolean;
  onTap?: (x: number, y: number) => void;
  layout?: { 
    width: number; height: number; offsetX: number; offsetY: number; 
    visualWidth?: number; visualHeight?: number; 
    visualOriginX?: number; visualOriginY?: number; 
  };
}

export const InteractiveMapFrame = forwardRef(function InteractiveMapFrame({ children, onRotate, rotationShared, enableRotation = false, onTap, layout }: Props, ref) {
  const containerW = useSharedValue(400);
  const containerH = useSharedValue(600);

  const scale      = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const rotation   = useSharedValue(0);

  const clamp = (val: number, min: number, max: number) => {
    'worklet';
    return Math.min(Math.max(val, min), max);
  };

  const getFinalBounds = (s: number) => {
    'worklet';
    const cW = containerW.value;
    const cH = containerH.value;
    if (!layout) return { minTx: -cW * 0.5, maxTx: cW * 0.5, minTy: -cH * 0.5, maxTy: cH * 0.5 };
    const effectiveW = layout.visualWidth ?? layout.width;
    const effectiveH = layout.visualHeight ?? layout.height;
    const padX = cW * 0.15;
    const padY = cH * 0.15;
    const minTx = padX - s * effectiveW;
    const maxTx = cW - padX;
    const minTy = padY - s * effectiveH;
    const maxTy = cH - padY;
    const centerX = (minTx + maxTx) / 2;
    const centerY = (minTy + maxTy) / 2;

    return {
      minTx: maxTx > minTx ? minTx : centerX - 100,
      maxTx: maxTx > minTx ? maxTx : centerX + 100,
      minTy: maxTy > minTy ? minTy : centerY - 100,
      maxTy: maxTy > minTy ? maxTy : centerY + 100,
    };
  };

  const snapToBounds = (tx: number, ty: number, s: number) => {
    'worklet';
    const { minTx, maxTx, minTy, maxTy } = getFinalBounds(s);
    const targetX = clamp(tx, minTx, maxTx);
    const targetY = clamp(ty, minTy, maxTy);
    if (tx !== targetX) translateX.value = withSpring(targetX, SPRING);
    if (ty !== targetY) translateY.value = withSpring(targetY, SPRING);
  };

  const doResetCamera = useCallback((animate = true) => {
    const { minTx, maxTx, minTy, maxTy } = getFinalBounds(1);
    const cx = layout?.visualWidth !== undefined ? (containerW.value / 2) - layout.visualWidth / 2 : (minTx + maxTx) / 2;
    const cy = layout?.visualHeight !== undefined ? (containerH.value / 2) - layout.visualHeight / 2 : (minTy + maxTy) / 2;
    if (animate) {
      scale.value = withSpring(1, SPRING);
      translateX.value = withSpring(cx, SPRING);
      translateY.value = withSpring(cy, SPRING);
      rotation.value = withSpring(0, SPRING);
    } else {
      cancelAnimation(scale); cancelAnimation(translateX);
      cancelAnimation(translateY); cancelAnimation(rotation);
      scale.value = 1; translateX.value = cx; translateY.value = cy; rotation.value = 0;
    }
  }, [layout, containerW, containerH, scale, translateX, translateY, rotation]);

  const onContainerLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const isFirstTime = containerW.value === 400;
    containerW.value = width;
    containerH.value = height;
    if (isFirstTime && layout) {
      requestAnimationFrame(() => doResetCamera(false));
    }
  }, [layout, doResetCamera]);

  // Reactively recenter whenever the map loads a new structural layout
  React.useEffect(() => {
    if (layout && containerW.value > 0) {
      requestAnimationFrame(() => doResetCamera(true));
    }
  }, [layout, doResetCamera]);

  useImperativeHandle(ref, () => ({
    resetCamera: doResetCamera,
    animateTo: (toX: number, toY: number, toScale: number) => {
      scale.value = withSpring(toScale, SPRING);
      translateX.value = withSpring(toX, SPRING);
      translateY.value = withSpring(toY, SPRING);
    },
  }));

  const prevPinchScale = useSharedValue(1);
  const startRot = useSharedValue(0);
  const startTX = useSharedValue(0);
  const startTY = useSharedValue(0);

  const panGesture = Gesture.Pan()
    .onStart(() => {
      'worklet';
      cancelAnimation(translateX);
      cancelAnimation(translateY);
      startTX.value = translateX.value;
      startTY.value = translateY.value;
    })
    .onChange((e) => {
      'worklet';
      if (e.numberOfPointers === 1) {
        translateX.value += e.changeX;
        translateY.value += e.changeY;
      }
    })
    .onEnd((e) => {
      'worklet';
      const { minTx, maxTx, minTy, maxTy } = getFinalBounds(scale.value);
      translateX.value = withDecay({ velocity: e.velocityX, deceleration: 0.988, clamp: [minTx, maxTx], rubberBandEffect: true });
      translateY.value = withDecay({ velocity: e.velocityY, deceleration: 0.988, clamp: [minTy, maxTy], rubberBandEffect: true });
    });

  const pinchGesture = Gesture.Pinch()
    .onStart(() => { 
        'worklet'; 
        cancelAnimation(scale); 
        cancelAnimation(translateX); 
        cancelAnimation(translateY); 
        prevPinchScale.value = 1; 
    })
    .onUpdate((e) => {
      'worklet';
      const frameRatio = e.scale / prevPinchScale.value;
      prevPinchScale.value = e.scale;
      // Canonical single-step focal-point zoom: no separate focalDelta step
      const newScale = clamp(scale.value * frameRatio, MIN_SCALE, MAX_SCALE);
      const appliedRatio = newScale / scale.value;
      scale.value = newScale;
      translateX.value = e.focalX - (e.focalX - translateX.value) * appliedRatio;
      translateY.value = e.focalY - (e.focalY - translateY.value) * appliedRatio;
    })
    .onEnd(() => {
      'worklet';
      const s = clamp(scale.value, MIN_SCALE, MAX_SCALE);
      if (scale.value !== s) { scale.value = withSpring(s, SPRING); runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Light); }
      snapToBounds(translateX.value, translateY.value, s);
    });

  const lastRotEmit = useSharedValue(0);

  const rotationGesture = Gesture.Rotation()
    .onStart(() => { 
      'worklet'; 
      cancelAnimation(rotation); 
      startRot.value = rotation.value; 
      lastRotEmit.value = rotation.value;
    })
    .onUpdate((e) => {
      'worklet';
      if (!enableRotation) return;
      rotation.value = startRot.value + e.rotation;
      if (rotationShared) rotationShared.value = rotation.value;
    })
    .onEnd(() => {
      'worklet';
      if (!enableRotation) {
        rotation.value = withSpring(0, SPRING);
      } else {
        const snapAngle = Math.round(rotation.value / (Math.PI / 3)) * (Math.PI / 3);
        rotation.value = withSpring(snapAngle, SPRING);
        if (rotationShared) {
          rotationShared.value = withSpring(snapAngle, SPRING, (finished) => {
            if (finished && onRotate) {
              runOnJS(onRotate)(snapAngle);
            }
          });
        }
      }
    });

  const doubleTapGesture = Gesture.Tap().numberOfTaps(2).onEnd((e) => {
    'worklet';
    const newScale = Math.min(scale.value * 2, MAX_SCALE);
    const ratio = newScale / scale.value;
    const { minTx, maxTx, minTy, maxTy } = getFinalBounds(newScale);
    scale.value = withSpring(newScale, SPRING);
    translateX.value = withSpring(clamp(e.x - (e.x - translateX.value) * ratio, minTx, maxTx), SPRING);
    translateY.value = withSpring(clamp(e.y - (e.y - translateY.value) * ratio, minTy, maxTy), SPRING);
  });

  const singleTapGesture = Gesture.Tap().numberOfTaps(1).onEnd((e) => {
    'worklet';
    if (onTap) runOnJS(onTap)(e.x, e.y);
  });

  const composed = Gesture.Simultaneous(Gesture.Simultaneous(panGesture, pinchGesture, rotationGesture), Gesture.Exclusive(doubleTapGesture, singleTapGesture));

  return (
    <GestureHandlerRootView style={styles.root}>
      <GestureDetector gesture={composed}>
        <View style={styles.fill} onLayout={onContainerLayout}>
          <MapGestureContext.Provider value={{ tx: translateX, ty: translateY, scale, rotation }}>
            {children}
          </MapGestureContext.Provider>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
});
