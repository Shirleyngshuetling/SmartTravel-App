import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily } from '../GlobalStyles';
import { useTranslation } from 'react-i18next';

const DatePickerModal = ({ visible, onClose, onSelect, initialStartDate, initialEndDate }) => {
  const { t } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const modalWidth = Math.min(screenWidth - 40, 400); // overlay padding 20 each side
  const calendarWidth = modalWidth - 40; // modal padding 20 each side
  const cellSize = Math.floor(calendarWidth / 7);

  const [selectedStart, setSelectedStart] = useState(initialStartDate);
  const [selectedEnd, setSelectedEnd] = useState(initialEndDate);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectingStart, setSelectingStart] = useState(true);

  useEffect(() => {
    if (initialStartDate) setSelectedStart(initialStartDate);
    if (initialEndDate) setSelectedEnd(initialEndDate);
  }, [initialStartDate, initialEndDate]);

  const getDaysInMonth = (date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayOfMonth = new Date(year, month, 1).getDay();
    
    return { daysInMonth, firstDayOfMonth };
  };

  const handleDateSelect = (day) => {
    const selectedDate = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth(),
      day
    );

    if (selectingStart) {
      setSelectedStart(selectedDate);
      setSelectingStart(false);
      // If end date is before start date, reset it
      if (selectedEnd && selectedDate > selectedEnd) {
        setSelectedEnd(null);
      }
    } else {
      if (selectedStart && selectedDate < selectedStart) {
        // If selecting end date before start, swap them
        setSelectedEnd(selectedStart);
        setSelectedStart(selectedDate);
      } else {
        setSelectedEnd(selectedDate);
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

  const formatDate = (date) => {
    if (!date) return t('select_date');
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const isDateInRange = (day) => {
    if (!selectedStart || !selectedEnd) return false;
    const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
    return date >= selectedStart && date <= selectedEnd;
  };

  const isDateSelected = (day) => {
    const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
    return (selectedStart && date.toDateString() === selectedStart.toDateString()) ||
           (selectedEnd && date.toDateString() === selectedEnd.toDateString());
  };

  const isDatePast = (day) => {
    const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return date < today;
  };

  const { daysInMonth, firstDayOfMonth } = getDaysInMonth(currentMonth);
  const monthName = currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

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
              <Text style={styles.title}>Select Travel Dates</Text>
              {!selectedStart && !selectedEnd && (
                <Text style={styles.subtitle}>Choose start and end dates for your trip</Text>
              )}
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={24} color="#666" />
            </TouchableOpacity>
          </View>

          {/* Date Range Display */}
          <View style={styles.dateRangeContainer}>
            <TouchableOpacity
              style={[styles.dateBox, selectingStart && styles.dateBoxActive]}
              onPress={() => setSelectingStart(true)}
            >
              <Text style={styles.dateLabel}>Start Date</Text>
              <Text style={[
                styles.dateValue,
                selectingStart && styles.dateValueActive
              ]}>
                {formatDate(selectedStart)}
              </Text>
            </TouchableOpacity>

            <Ionicons name="arrow-forward" size={20} color="#999" />

            <TouchableOpacity
              style={[styles.dateBox, !selectingStart && styles.dateBoxActive]}
              onPress={() => setSelectingStart(false)}
            >
              <Text style={styles.dateLabel}>End Date</Text>
              <Text style={[
                styles.dateValue,
                !selectingStart && styles.dateValueActive
              ]}>
                {formatDate(selectedEnd)}
              </Text>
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
                <Text key={day} style={[styles.weekdayText, { width: cellSize }]}>{day}</Text>
              ))}
            </View>

            {/* Calendar Days */}
            <View style={styles.daysContainer}>
              {Array.from({ length: firstDayOfMonth }).map((_, index) => (
                <View key={`empty-${index}`} style={{ width: cellSize, height: cellSize }} />
              ))}

              {Array.from({ length: daysInMonth }).map((_, index) => {
                const day = index + 1;
                const inRange = isDateInRange(day);
                const selected = isDateSelected(day);
                const past = isDatePast(day);

                return (
                  <TouchableOpacity
                    key={day}
                    style={[
                      styles.dayCell,
                      { width: cellSize, height: cellSize },
                      inRange && styles.dayCellInRange,
                      selected && styles.dayCellSelected,
                    ]}
                    onPress={() => handleDateSelect(day)}
                    disabled={past}
                  >
                    <Text style={[
                      styles.dayText,
                      selected && styles.dayTextSelected,
                      inRange && !selected && styles.dayTextInRange,
                      past && styles.dayTextPast,
                    ]}>
                      {day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Confirm Button */}
          {selectedStart && selectedEnd ? (
            <TouchableOpacity
              style={styles.confirmButton}
              onPress={handleConfirm}
            >
              <Text style={styles.confirmButtonText}>Confirm Dates</Text>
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
    textAlign: 'center',
    fontSize: 12,
    fontFamily: FontFamily.interMedium,
    color: '#999',
  },
  daysContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
  },
  dayCellInRange: {
    backgroundColor: '#F0F0F0',
  },
  dayCellSelected: {
    backgroundColor: '#333',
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

export default DatePickerModal;