import { useState } from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, ScrollView, Modal, TextInput, Alert, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system/next';
import * as Sharing from 'expo-sharing';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { useApiClient } from '../utils/apiClient';
import { useFavorites } from '../contexts/FavoritesContext';
import { usePlaces } from '../contexts/PlacesContext';
import { useTripContext } from '../contexts/TripContext';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const PrivacySettings = ({ navigation }) => {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const { apiFetch } = useApiClient();
  const { clearFavorites } = useFavorites();
  const { clearCache } = usePlaces();
  const { resetTripContext } = useTripContext();
  const theme = useThemeColor();

  const [analytics, setAnalytics] = useState(true);
  const [personalizedAds, setPersonalizedAds] = useState(false);

  const [exportLoading, setExportLoading] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');

  const PrivacyOption = ({ title, description, value, onValueChange }) => (
    <View style={styles.optionCard}>
      <View style={styles.optionTextContainer}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionDescription}>{description}</Text>
      </View>
      <Switch
        trackColor={{ false: '#ddd', true: '#d9c4f0' }}
        thumbColor={value ? theme.primary : '#f4f3f4'}
        onValueChange={onValueChange}
        value={value}
      />
    </View>
  );

  const handleExportData = () => {
    Alert.alert(
      t('download_data'),
      t('export_data_confirm'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('confirm'),
          onPress: async () => {
            setExportLoading(true);
            try {
              const data = await apiFetch(`${API_BASE_URL}/api/user/export-data`);
              const jsonString = JSON.stringify(data, null, 2);
              const file = new File(Paths.document, 'my-data.json');
              file.write(jsonString);
              if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(file.uri, {
                  mimeType: 'application/json',
                  dialogTitle: t('download_data'),
                });
              } else {
                Alert.alert(t('success'), t('export_data_success'));
              }
            } catch {
              Alert.alert(t('error'), t('export_data_error'));
            } finally {
              setExportLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      t('delete_account'),
      t('delete_account_warning'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('delete'),
          style: 'destructive',
          onPress: () => {
            setPasswordInput('');
            setDeleteModalVisible(true);
          },
        },
      ]
    );
  };

  const handleDeleteConfirm = async () => {
    if (!passwordInput.trim()) return;
    setDeleteLoading(true);
    try {
      await apiFetch(`${API_BASE_URL}/api/user/account`, {
        method: 'DELETE',
        body: JSON.stringify({ password: passwordInput }),
      });
      setDeleteModalVisible(false);
      clearFavorites();
      clearCache();
      resetTripContext();
      logout();
      navigation.reset({ index: 0, routes: [{ name: 'RealLogin' }] });
    } catch {
      Alert.alert(t('error'), t('delete_account_error'));
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} colors={[theme.primary, theme.light]}>
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.headerContainer}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('privacy')}</Text>
          <View style={{ width: 32 }} />
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.sectionLabel}>Data Preferences</Text>

        <PrivacyOption
          title={t('usage_analytics')}
          description={t('analytics_desc')}
          value={analytics}
          onValueChange={setAnalytics}
        />

        <PrivacyOption
          title={t('personalized_recommendations')}
          description={t('recommendations_desc')}
          value={personalizedAds}
          onValueChange={setPersonalizedAds}
        />

        <Text style={[styles.sectionLabel, { marginTop: 20 }]}>Your Data</Text>

        <TouchableOpacity style={styles.actionItem} onPress={handleExportData} disabled={exportLoading}>
          {exportLoading
            ? <ActivityIndicator size="small" color="#6b4c9a" style={{ marginRight: 12 }} />
            : <Ionicons name="download-outline" size={20} color="#6b4c9a" />}
          <Text style={styles.actionText}>{t('download_data')}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionItem} onPress={handleDeleteAccount}>
          <Ionicons name="trash-outline" size={20} color="#ff4d4d" />
          <Text style={[styles.actionText, { color: '#ff4d4d' }]}>{t('delete_account')}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !deleteLoading && setDeleteModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            onPress={() => !deleteLoading && setDeleteModalVisible(false)}
          />
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>{t('delete_account')}</Text>
            <Text style={styles.modalWarning}>{t('delete_account_warning')}</Text>
            <Text style={styles.modalLabel}>{t('enter_password_to_confirm')}</Text>
            <TextInput
              style={styles.passwordInput}
              secureTextEntry
              value={passwordInput}
              onChangeText={setPasswordInput}
              placeholder="••••••••"
              editable={!deleteLoading}
              autoCapitalize="none"
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.cancelBtn]}
                onPress={() => setDeleteModalVisible(false)}
                disabled={deleteLoading}
              >
                <Text style={styles.cancelBtnText}>{t('cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.deleteBtn]}
                onPress={handleDeleteConfirm}
                disabled={deleteLoading || !passwordInput.trim()}
              >
                {deleteLoading
                  ? <ActivityIndicator size="small" color="#fff" />
                  : <Text style={styles.deleteBtnText}>{t('delete')}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  scrollContent: { padding: 20 },
  sectionLabel: { fontSize: 13, textTransform: 'uppercase', color: '#999', marginBottom: 12, letterSpacing: 1 },
  optionCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f8f8', padding: 16, borderRadius: 12, marginBottom: 12 },
  optionTextContainer: { flex: 1, paddingRight: 10 },
  optionTitle: { fontSize: 16, fontFamily: FontFamily.interSemiBold, color: Color.colorBlack, marginBottom: 4 },
  optionDescription: { fontSize: 13, color: '#666', lineHeight: 18 },
  actionItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8f8f8', padding: 18, borderRadius: 12, marginBottom: 12 },
  actionText: { marginLeft: 12, fontSize: 15, fontFamily: FontFamily.interMedium, color: Color.colorBlack },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  modalContainer: { width: '85%', backgroundColor: '#fff', borderRadius: 16, padding: 24, elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12 },
  modalTitle: { fontSize: 18, fontFamily: FontFamily.interSemiBold, color: '#222', marginBottom: 12 },
  modalWarning: { fontSize: 13, color: '#666', lineHeight: 20, marginBottom: 16 },
  modalLabel: { fontSize: 14, fontFamily: FontFamily.interMedium, color: '#333', marginBottom: 8 },
  passwordInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 15, marginBottom: 20, color: '#222' },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  modalBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 8, minWidth: 80, alignItems: 'center' },
  cancelBtn: { backgroundColor: '#f0f0f0' },
  deleteBtn: { backgroundColor: '#ff4d4d' },
  cancelBtnText: { fontSize: 15, color: '#333', fontFamily: FontFamily.interMedium },
  deleteBtnText: { fontSize: 15, color: '#fff', fontFamily: FontFamily.interSemiBold },
});

export default PrivacySettings;
