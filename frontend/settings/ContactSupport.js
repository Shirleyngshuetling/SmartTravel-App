import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Linking,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';
import { adjustColor, IconWallpaper, useThemeColor } from '../utils/themeUtils';
import { useTranslation } from 'react-i18next';
import { useTripContext } from '../contexts/TripContext';

/**
 * Contact Support Screen
 * Displays the support email and a button to open the device's email app.
 */
const ContactSupport = ({ navigation }) => {
  const { t } = useTranslation();
  const supportEmail = "nottscsteam12@gmail.com";
  const theme = useThemeColor();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const handleOpenEmail = () => {
    // mailto: protocol opens the default email client
    const url = `mailto:${supportEmail}?subject=Support Request&body=Hi SmartTravel Team,`;
    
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
    <View style={[styles.container, { backgroundColor: '#ffffff' }]}>
      {/* Top Bar Header */}
      <LinearGradient
        style={styles.topBar}
        locations={[0, 0.76]}
        colors={[theme.primary, theme.light]}
      >
        <IconWallpaper plan={theme.plan} />
        <SafeAreaView edges={['top']} style={styles.safeArea}>
          <View style={styles.headerContainer}>
            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="arrow-back" size={24} color={Color.colorWhite} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('customer_service') || 'Customer Service'}</Text>
            <View style={{ width: 32 }} />
          </View>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.emailBadge, { backgroundColor: theme.veryLight }]}>
          <Ionicons name="mail" size={20} color={theme.dark} />
          <Text style={[styles.emailText, { color: theme.dark }]}>{supportEmail}</Text>
        </View>

        <Text style={[styles.title, { color: '#333333' }]}>
          {t('get_in_touch') || 'Get in Touch'}
        </Text>
        
        <Text style={[styles.description, { color: '#666666' }]}>
          {t('contact_description') || "Have questions or need help with your trip? Click the button below to send us an email directly."}
        </Text>

        {/* Display the Email Address */}
        <View style={[styles.emailBadge, { backgroundColor: '#f8f8f8' }]}>
          <Ionicons name="mail" size={20} color={'#ae3cff'} />
          <Text style={[styles.emailText, { color: '#333333' }]}>{supportEmail}</Text>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.label}>{t('message') || 'Message'}</Text>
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

        <TouchableOpacity style={[styles.sendButton, { backgroundColor: theme.primary }]} onPress={handleSendEmail}>
          <Text style={styles.sendButtonText}>{t('send_message') || 'Send Message'}</Text>
          <Ionicons name="paper-plane" size={20} color={Color.colorWhite} />
        </TouchableOpacity>

        <Text style={[styles.footerNote, { color: '#888888' }]}>
          {t('support_hours') || "We usually respond within 24 hours."}
        </Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: { width: '100%', paddingBottom: 12 },
  safeArea: { paddingTop: Platform.OS === 'android' ? 10 : 0 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, fontFamily: FontFamily.interSemiBold, color: Color.colorWhite },
  backButton: { padding: 4 },
  scrollContent: { padding: 30, alignItems: 'center' },
  
  iconCircle: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#f3e8ff', justifyContent: 'center', alignItems: 'center', marginBottom: 24, marginTop: 20 },
  title: { fontSize: 24, fontFamily: FontFamily.interSemiBold, marginBottom: 12 },
  description: { textAlign: 'center', marginBottom: 30, lineHeight: 22, fontSize: 15 },
  
  emailBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginBottom: 40, borderWidth: 1, borderColor: '#eee' },
  emailText: { marginLeft: 10, fontFamily: FontFamily.interSemiBold, fontSize: 16 },
  
  actionButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 18, paddingHorizontal: 30, borderRadius: 16, gap: 12, width: '100%', shadowColor: "#ae3cff", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
  actionButtonText: { color: Color.colorWhite, fontSize: 18, fontFamily: FontFamily.interSemiBold },
  
  footerNote: { marginTop: 30, fontSize: 13, fontFamily: FontFamily.interRegular }
});

export default ContactSupport;