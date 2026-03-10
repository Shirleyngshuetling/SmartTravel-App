/**
 * This file comtains a sheet whete the users can veview and tweak an iteinerary times, 
 * then it will save all stops directly to their device calendar via the util -> calendarExort.js
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
    requestCalendarPermission,
    getOrCreateCalendar,
    saveEventToCalendar,
    buildEventsFromDayAssignments,
    } from "../utils/calendarExport";