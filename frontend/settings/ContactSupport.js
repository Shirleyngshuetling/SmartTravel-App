import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';

const ContactSupport = ({ navigation }) => {
  const { t } = useTranslation();
  const theme = useThemeColor();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const supportEmail = "nottscsteam12@gmail.com";

  const handleOpenEmail = () => {
    // mailto: protocol opens the default email client
    const url = `mailto:${supportEmail}?subject=${subject}&body=${message}`;
    
    Linking.canOpenURL(url)
      .then((supported) => {
        if (supported) {
          Linking.openURL(url);
        } else {
          alert(t('email_not_supported') || "Could not open email app.");
        }
      })
      .catch((err) => console.error('An error occurred', err));
  };

  return (
    <View style={styles.container}>
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={[theme.primary, theme.light]}
      >
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerContainer}>
            <TouchableOpacity onPress={() => navigation.goBack()}>
              <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Customer Service</Text>
            <View style={{ width: 32 }} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.emailBadge, { backgroundColor: theme.veryLight }]}>
          <Ionicons name="mail" size={20} color={theme.dark} />
          <Text style={[styles.emailText, { color: theme.dark }]}>{supportEmail}</Text>
        </View>

        <Text style={styles.instruction}>
          {t('contact_support_instruction')}
        </Text>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Subject</Text>
          <TextInput
            style={styles.input}
            placeholder={t('subject_placeholder')}
            value={subject}
            onChangeText={setSubject}
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>Message</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder={t('message_placeholder')}
            multiline
            numberOfLines={6}
            value={message}
            onChangeText={setMessage}
            textAlignVertical="top"
          />
        </View>

        <TouchableOpacity style={[styles.sendButton, { backgroundColor: theme.primary }]} onPress={handleOpenEmail}>
          <Text style={styles.sendButtonText}>Send Message</Text>
          <Ionicons name="paper-plane" size={20} color={Color.colorWhite} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  scrollContent: { padding: 20 },
  emailBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f3e8ff', alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, marginBottom: 16 },
  emailText: { marginLeft: 8, color: '#6b4c9a', fontFamily: FontFamily.interSemiBold, fontSize: 15 },
  instruction: { textAlign: 'center', color: '#666', marginBottom: 24, lineHeight: 20 },
  inputGroup: { marginBottom: 20 },
  label: { fontSize: 14, fontFamily: FontFamily.interMedium, color: Color.colorBlack, marginBottom: 8 },
  input: { backgroundColor: '#f8f8f8', borderRadius: 12, padding: 16, fontSize: 16, borderBottomWidth: 1, borderBottomColor: '#d9c4f0' },
  textArea: { height: 150 },
  sendButton: { backgroundColor: '#C1AAFB', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 18, borderRadius: 12, marginTop: 10, gap: 10 },
  sendButtonText: { color: Color.colorWhite, fontSize: 16, fontFamily: FontFamily.interSemiBold },
});

export default ContactSupport;