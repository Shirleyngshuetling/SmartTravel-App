import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { FontFamily } from '../GlobalStyles';

const TripDateRangeModal = ({ visible, onClose, onSelect, initialStartDate, initialEndDate }) => {
  const { t, i18n } = useTranslation();

  const [selectedStart, setSelectedStart] = useState(initialStartDate);
  const [selectedEnd, setSelectedEnd] = useState(initialEndDate);
  const [currentMonth, setCurrentMonth] = useState(new Date());

  useEffect(() => {
    if (initialStartDate) setSelectedStart(initialStartDate);
    if (initialEndDate) setSelectedEnd(initialEndDate);
  }, [initialStartDate, initialEndDate]);

  const generateCalendarGrid = () => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const startDow = new Date(year, month, 1).getDay();
    const grid = [];
    for (let i = 0; i < startDow; i++) grid.push(null);
    for (let i = 1; i <= daysInMonth; i++) grid.push(new Date(year, month, i));
    while (grid.length < 42) grid.push(null);
    return grid;
  };

  const handleDateSelect = (date) => {
    if (!date) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (date < today) return;
    if (!selectedStart || (selectedStart && selectedEnd)) {
      setSelectedStart(date);
      setSelectedEnd(null);
    } else if (selectedStart && !selectedEnd) {
      if (date < selectedStart) {
        setSelectedStart(date);
        setSelectedEnd(null);
      } else {
        setSelectedEnd(date);
      }
    }
  };

  const handleConfirm = () => {
    if (selectedStart && selectedEnd) {
      onSelect(selectedStart, selectedEnd);
      onClose();
    }
  };

  const handlePrevMonth = () => {
    const newDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1);
    const today = new Date();
    if (
      newDate.getFullYear() < today.getFullYear() ||
      (newDate.getFullYear() === today.getFullYear() && newDate.getMonth() < today.getMonth())
    ) {
      return;
    }
    setCurrentMonth(newDate);
  };

  const handleNextMonth = () => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1));
  };


  const isSelected = (date) => {
    if (!date) return null;
    const dTime = new Date(date).setHours(0, 0, 0, 0);
    const sTime = selectedStart ? new Date(selectedStart).setHours(0, 0, 0, 0) : null;
    const eTime = selectedEnd ? new Date(selectedEnd).setHours(0, 0, 0, 0) : null;
    if (sTime !== null && eTime !== null && sTime === eTime && sTime === dTime) return 'single';
    if (sTime === dTime) return 'start';
    if (eTime === dTime) return 'end';
    if (sTime && eTime && dTime > sTime && dTime < eTime) return 'middle';
    return null;
  };

  const getLocaleCode = () => {
    const languageMap = {
      en: 'en-US',
      es: 'es-ES',
      fr: 'fr-FR',
      de: 'de-DE',
      it: 'it-IT',
      ar: 'ar-SA',
      zh: 'zh-CN',
    };
    return languageMap[i18n.language] || 'en-US';
  };

  const monthName = currentMonth.toLocaleDateString(getLocaleCode(), { month: 'long', year: 'numeric' });

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.title}>{t('select_travel_dates')}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          {/* Month Navigation */}
          <View style={styles.monthHeader}>
            <TouchableOpacity onPress={handlePrevMonth} style={styles.monthButton}>
              <Ionicons name="chevron-back" size={24} color="#333" />
            </TouchableOpacity>
            <Text style={styles.monthText}>{monthName}</Text>
            <TouchableOpacity onPress={handleNextMonth} style={styles.monthButton}>
              <Ionicons name="chevron-forward" size={24} color="#333" />
            </TouchableOpacity>
          </View>

          {/* Calendar */}
          <View style={styles.calendar}>
            {/* Weekday Headers */}
            <View style={styles.weekdayRow}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
                <Text key={day} style={styles.weekdayText}>{day}</Text>
              ))}
            </View>

            {/* Calendar Days */}
            {(() => {
              const grid = generateCalendarGrid();
              const rows = [];
              for (let r = 0; r < 6; r++) rows.push(grid.slice(r * 7, r * 7 + 7));
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              return rows.map((row, ri) => (
                <View key={ri} style={styles.calendarRow}>
                  {row.map((date, ci) => {
                    if (!date) return <View key={ci} style={styles.dayCell} />;
                    const status = isSelected(date);
                    const isPast = date < today;
                    return (
                      <TouchableOpacity
                        key={ci}
                        style={[
                          styles.dayCell,
                          status === 'start' && styles.dayCellStart,
                          status === 'end' && styles.dayCellEnd,
                          status === 'middle' && styles.dayCellMiddle,
                          status === 'single' && styles.dayCellSingle,
                        ]}
                        onPress={() => handleDateSelect(date)}
                        disabled={isPast}
                      >
                        <Text style={[
                          styles.dayText,
                          (status === 'start' || status === 'end' || status === 'single') && styles.dayTextSelected,
                          status === 'middle' && styles.dayTextInRange,
                          isPast && styles.dayTextPast,
                        ]}>
                          {date.getDate()}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ));
            })()}
          </View>

          {/* Confirm Button */}
          {selectedStart && selectedEnd ? (
            <TouchableOpacity
              style={styles.confirmButton}
              onPress={handleConfirm}
            >
              <Text style={styles.confirmButtonText}>{t('confirm_dates')}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={onClose}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    width: '100%',
    maxWidth: 400,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  headerLeft: {
    flex: 1,
    marginRight: 12,
  },
  title: {
    fontSize: 20,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: FontFamily.interRegular,
    color: '#999',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dateRangeContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    gap: 12,
  },
  dateBox: {
    flex: 1,
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    padding: 12,
    borderWidth: 2,
    borderColor: '#f0f0f0',
  },
  dateBoxActive: {
    borderColor: '#333',
    backgroundColor: '#F5F5F5',
  },
  dateLabel: {
    fontSize: 11,
    fontFamily: FontFamily.interMedium,
    color: '#999',
    marginBottom: 4,
  },
  dateValue: {
    fontSize: 13,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#333',
  },
  dateValueActive: {
    color: '#333',
  },
  monthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  monthButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f9f9f9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthText: {
    fontSize: 16,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#333',
  },
  calendar: {
    marginBottom: 20,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  weekdayText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontFamily: FontFamily.interMedium,
    color: '#999',
  },
  calendarRow: {
    flexDirection: 'row',
  },
  dayCell: {
    flex: 1,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 2,
  },
  dayCellStart: {
    backgroundColor: '#333',
    borderTopLeftRadius: 22,
    borderBottomLeftRadius: 22,
  },
  dayCellEnd: {
    backgroundColor: '#333',
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
  },
  dayCellSingle: {
    backgroundColor: '#333',
    borderRadius: 22,
  },
  dayCellMiddle: {
    backgroundColor: '#F0F0F0',
  },
  dayText: {
    fontSize: 14,
    fontFamily: FontFamily.interMedium,
    color: '#333',
  },
  dayTextSelected: {
    color: '#fff',
    fontWeight: '600',
  },
  dayTextInRange: {
    color: '#333',
  },
  dayTextPast: {
    color: '#ccc',
  },
  confirmButton: {
    backgroundColor: '#333',
    borderRadius: 30,
    paddingVertical: 16,
    alignItems: 'center',
  },
  confirmButtonText: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#fff',
  },
  cancelButton: {
    backgroundColor: '#f5f5f5',
    borderRadius: 30,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  cancelButtonText: {
    fontSize: 15,
    fontFamily: FontFamily.interSemiBold,
    fontWeight: '600',
    color: '#666',
  },
});

export default TripDateRangeModal;