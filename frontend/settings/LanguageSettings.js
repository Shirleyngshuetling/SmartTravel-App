import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';

const LanguageSettings = ({ navigation }) => {
  const languages = [
    { id: 1, name: 'English', sub: 'United States', code: 'EN' },
    { id: 2, name: 'Español', sub: 'España', code: 'ES' },
    { id: 3, name: 'Français', sub: 'France', code: 'FR' },
    { id: 4, name: 'Deutsch', sub: 'Deutschland', code: 'DE' },
    { id: 5, name: 'Italiano', sub: 'Italia', code: 'IT' },
  ];

  const [selectedLanguage, setSelectedLanguage] = useState('EN');

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} locations={[0, 0.76]} colors={['#ae3cff', Color.colorPlum]}>
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerContainer}>
            <TouchableOpacity onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={24} color={Color.colorWhite} /></TouchableOpacity>
            <Text style={styles.headerTitle}>Language</Text>
            <View style={{ width: 32 }} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.description}>Select your preferred language for the application interface.</Text>
        {languages.map((lang) => (
          <TouchableOpacity 
            key={lang.id} 
            style={[styles.item, selectedLanguage === lang.code && styles.itemSelected]}
            onPress={() => setSelectedLanguage(lang.code)}
          >
            <View>
              <Text style={styles.itemName}>{lang.name}</Text>
              <Text style={styles.itemSub}>{lang.sub}</Text>
            </View>
            {selectedLanguage === lang.code && <Ionicons name="checkmark-circle" size={24} color="#ae3cff" />}
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  safeArea: { paddingTop: 6 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  scrollContent: { paddingHorizontal: 20, paddingTop: 20 },
  description: { fontSize: 14, color: '#666', marginBottom: 20, textAlign: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f8f8f8', padding: 18, borderRadius: 12, marginBottom: 12, borderWidth: 2, borderColor: 'transparent' },
  itemSelected: { backgroundColor: '#f3e8ff', borderColor: '#ae3cff' },
  itemName: { fontSize: 16, fontFamily: FontFamily.interSemiBold, color: Color.colorBlack },
  itemSub: { fontSize: 13, color: '#666' }
});

export default LanguageSettings;