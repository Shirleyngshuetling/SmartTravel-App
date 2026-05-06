import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColor } from '../utils/themeUtils';

const SaveStatusIndicator = ({ status, onRetry }) => {
  const theme = useThemeColor();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (status === 'idle') {
      Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    } else {
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    }
  }, [status, opacity]);

  if (status === 'idle') {
    return null;
  }

  const config = {
    saving: {
      bg: '#f0f0f0',
      border: '#e0e0e0',
      textColor: '#888',
      text: 'Saving...',
    },
    saved: {
      bg: '#E8F5E9',
      border: '#C8E6C9',
      textColor: '#4CAF50',
      text: 'Saved',
      icon: 'checkmark-circle',
      iconColor: '#4CAF50',
    },
    error: {
      bg: '#FFF3F0',
      border: '#FFCDD2',
      textColor: '#E53935',
      text: 'Save failed',
      icon: 'alert-circle',
      iconColor: '#E53935',
    },
  };

  const c = config[status];
  if (!c) return null;

  const content = (
    <View style={[styles.pill, { backgroundColor: c.bg, borderColor: c.border }]}>
      {status === 'saving' ? (
        <ActivityIndicator size={12} color={theme.primary} />
      ) : (
        <Ionicons name={c.icon} size={14} color={c.iconColor} />
      )}
      <Text style={[styles.text, { color: c.textColor }]}>{c.text}</Text>
      {status === 'error' && (
        <Text style={styles.retryText}>· Retry</Text>
      )}
    </View>
  );

  if (status === 'error' && onRetry) {
    return (
      <Animated.View style={{ opacity }}>
        <TouchableOpacity onPress={onRetry} activeOpacity={0.7}>
          {content}
        </TouchableOpacity>
      </Animated.View>
    );
  }

  return <Animated.View style={{ opacity }}>{content}</Animated.View>;
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    gap: 5,
  },
  text: {
    fontSize: 11,
    fontWeight: '600',
  },
  retryText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#E53935',
  },
});

export default SaveStatusIndicator;
