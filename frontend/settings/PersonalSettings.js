import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import { useApiClient } from '../utils/apiClient';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const PersonalSettings = ({ navigation , route }) => {
  const [name, setName] = useState('user1');
  const [email, setEmail] = useState('user1@travel.com');
  const { apiFetch } = useApiClient();

  // --- Add the logic here ---
const handleEditPhoto = async () => {
  try {
    const { userId, onPhotoUpdate } = route.params || {};

    if (!userId) {
      console.error("No User ID found in route params!");
      return;
    }

    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.2,
      base64: true,
    });

    if (!result.canceled) {
      const base64Data = `data:image/jpeg;base64,${result.assets[0].base64}`;

      await apiFetch(`${API_BASE_URL}/api/profile-image/upload`, {
        method: 'POST',
        body: JSON.stringify({ userId, image: base64Data }),
      });

      if (onPhotoUpdate) onPhotoUpdate(base64Data);
      Alert.alert("Success", "Photo changed!");
    }
  } catch (error) {
    console.error("Error details:", error);
    Alert.alert("Error", "Could not upload photo.");
  }
};

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} colors={['#ae3cff', Color.colorPlum]}>
        <SafeAreaView edges={['top']} style={styles.headerContainer}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Personal Details</Text>
          <TouchableOpacity><Text style={styles.saveBtn}>Save</Text></TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        
        {/* New Change Photo Button */}
        <TouchableOpacity style={styles.photoEditButton} onPress={handleEditPhoto}>
          <View style={styles.iconCircle}>
            <Ionicons name="image-outline" size={24} color="#ae3cff" />
          </View>
          <View style={styles.photoTextWrapper}>
            <Text style={styles.photoLabel}>Profile Picture</Text>
            <Text style={styles.photoSubtext}>Tap to change your photo</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#ccc" />
        </TouchableOpacity>

        <View style={styles.divider} />

        <View style={styles.inputWrapper}>
          <Text style={styles.label}>Full Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} />
        </View>

        <View style={styles.inputWrapper}>
          <Text style={styles.label}>Email Address</Text>
          <TextInput style={styles.input} value={email} keyboardType="email-address" onChangeText={setEmail} />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, color: Color.colorWhite, fontFamily: FontFamily.interSemiBold },
  saveBtn: { color: Color.colorWhite, fontWeight: '700' },
  scrollContent: { padding: 20 },
  
  // --- New Styles for the Photo Button ---
  photoEditButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    marginBottom: 10,
  },
  iconCircle: {
    width: 45,
    height: 45,
    borderRadius: 22.5,
    backgroundColor: '#f3e8ff',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },
  photoTextWrapper: { flex: 1 },
  photoLabel: { fontSize: 16, fontFamily: FontFamily.interSemiBold, color: '#333' },
  photoSubtext: { fontSize: 13, color: '#888', marginTop: 2 },
  divider: { height: 1, backgroundColor: '#eee', marginBottom: 25 },
  
  inputWrapper: { marginBottom: 24 },
  label: { fontSize: 14, color: '#666', marginBottom: 8, fontFamily: FontFamily.interMedium },
  input: { backgroundColor: '#f8f8f8', padding: 16, borderRadius: 12, fontSize: 16, borderBottomWidth: 1, borderBottomColor: '#ae3cff' }
});

export default PersonalSettings;