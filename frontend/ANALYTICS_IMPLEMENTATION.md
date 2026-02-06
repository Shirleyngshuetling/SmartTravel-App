# User Behavior Analytics System / 用户行为分析系统

> **English** | [中文](#中文文档)

---

## Overview

This document describes the professional-grade user behavior analytics system implemented for SmartTravel App's Explore page. The system collects user interaction data to support intelligent recommendation algorithm training and optimization.

## Architecture

```
frontend/
├── utils/
│   └── AnalyticsService.js          # Core analytics service (singleton)
├── hooks/
│   └── useCardTracker.js            # Card tracking custom hook
├── components/
│   ├── TrackableCard.js             # Trackable card wrapper component
│   └── AnalyticsDebugPanel.js       # Debug panel component
└── screens/
    └── Explore.js                   # Main page with analytics integration
```

## Core Features

### 1. Automatically Tracked User Behaviors

| Event Type | Description | Trigger Condition |
|------------|-------------|-------------------|
| **Impression** | Card enters viewport | Card becomes visible on screen |
| **Click** | User taps on card | Card is pressed |
| **Dwell** | Time spent viewing card | Card leaves viewport after >500ms |
| **Scroll Depth** | How far user scrolled | Reaching 25%, 50%, 75%, 90% milestones |

### 2. Smart Features

- **Batch Reporting**: Events sent in batches (10 events or every 5 seconds)
- **Offline Support**: Automatic caching when network is unavailable, retry on reconnect
- **Performance Optimized**: Throttled processing (250ms), no UI impact
- **Visual Debugging**: Real-time statistics display panel
- **TEST_MODE Support**: Simulates successful sends without actual network requests

## Technical Implementation

### Visibility Detection

Uses `measureInWindow` API for accurate absolute screen position detection:

```javascript
// useCardTracker.js
cardRef.current.measureInWindow((x, y, width, height) => {
  const vTop = analyticsService.viewportTop;
  const vBottom = analyticsService.viewportBottom;

  const isOnScreen =
    x + width > 0 &&
    x < SCREEN_WIDTH &&
    y + height > vTop &&
    y < vBottom;
});
```

### Viewport Bounds

The visible content area excludes overlapping UI elements:
- **Top**: LinearGradient header + Map section + swipe handle
- **Bottom**: BottomBar (~70px) + AnalyticsDebugPanel (~60px)

Set dynamically via `handleScrollViewLayout`:

```javascript
// Explore.js
const handleScrollViewLayout = useCallback((event) => {
  const { y, height } = event.nativeEvent.layout;
  const BOTTOM_OVERLAY = 80;
  analyticsService.setViewportBounds(y, y + height - BOTTOM_OVERLAY);
}, []);
```

### Unique Card Tracking

Each card instance is tracked with a unique key to handle:
- Same place appearing in multiple sections
- Category switching without losing dwell data

```javascript
// Unique tracking key: id_surface_rank
const trackingKey = `${cardData.id}_${surface}_${rank}`;
```

## Event Data Format

Events sent to backend follow `database_design.md` specification:

```json
{
  "rec_id": "55671",
  "ts": "2025-02-05T10:35:11Z",
  "user_id": "u0001",
  "session_id": "sess_9c6c...",
  "event": "impression",
  "entity_type": "destination",
  "entity_id": "place_123",
  "city_id": 1,
  "context": {
    "surface": "explore",
    "rank": 2,
    "algo": "deepfm"
  },
  "metrics": {
    "dwell_ms": 3200,
    "scroll_depth": 0.75
  },
  "device": {
    "ua": "iOS/15.0",
    "platform": "ios",
    "model": "iPhone 13",
    "screen": { "w": 390, "h": 844 }
  }
}
```

## Usage Guide

### Basic Integration (Already Complete)

Explore.js is fully integrated. No additional configuration needed.

### Viewing Real-time Data

In development mode, debug panel at bottom shows:
- Session Info (Session ID, User ID)
- Event Statistics (Impressions, Clicks, Dwells, Total)
- Queue Status (Sent, Pending, Failed)

### Manual Controls

```javascript
import analyticsService from '../utils/AnalyticsService';

// Flush queue immediately
await analyticsService.flush();

// Reset statistics
analyticsService.resetStats();

// Get current stats
const stats = analyticsService.getStats();
```

### Using in Other Pages

```javascript
import TrackableCard from '../components/TrackableCard';
import analyticsService from '../utils/AnalyticsService';

// Initialize (usually in App.js)
useEffect(() => {
  analyticsService.initialize('user_id');
}, []);

// Use TrackableCard
<TrackableCard
  cardData={item}
  surface="your_page_name"
  rank={index}
  isFavorite={isFavorite(item.id)}
  onToggleFavorite={handleToggleFavorite}
  onVisibilityCheck={registerVisibilityChecker}
/>
```

## Testing Guide

### 1. Verify Analytics Working

1. Navigate to Explore page
2. Check debug panel is visible at bottom
3. Scroll page and observe:
   - **Impressions**: Increases when cards enter viewport
   - **Clicks**: Increases when tapping cards
   - **Dwells**: Increases when cards leave viewport (after >500ms)

### 2. Expected Behavior

| Action | Expected Impressions |
|--------|---------------------|
| Page load (map expanded) | ~2 cards |
| Page load (map collapsed) | ~4 cards |
| Scroll down | +2-3 cards per row revealed |
| Horizontal swipe | +1-2 cards per swipe |

### 3. Test Offline Support

1. Disable network/stop backend
2. Continue using app (scroll, tap)
3. Observe "Failed" count increase
4. Reconnect network
5. Click "Flush Queue"
6. Data should send successfully

## Production Configuration

Hide debug panel in production:

```javascript
// Explore.js
const [showDebugPanel, setShowDebugPanel] = useState(__DEV__);
// or
const [showDebugPanel, setShowDebugPanel] = useState(false);
```

---

<a name="中文文档"></a>

# 中文文档

## 概述

本文档描述了为 SmartTravel App 的 Explore 页面实施的专业级用户行为分析系统。该系统用于采集用户交互数据，支持智能推荐算法的训练和优化。

## 架构

```
frontend/
├── utils/
│   └── AnalyticsService.js          # 核心分析服务（单例模式）
├── hooks/
│   └── useCardTracker.js            # 卡片追踪自定义 Hook
├── components/
│   ├── TrackableCard.js             # 可追踪的卡片组件
│   └── AnalyticsDebugPanel.js       # 调试面板组件
└── screens/
    └── Explore.js                   # 已集成分析功能的主页面
```

## 核心功能

### 1. 自动采集的用户行为

| 事件类型 | 描述 | 触发条件 |
|---------|------|---------|
| **Impression (曝光)** | 卡片进入视野 | 卡片在屏幕上可见 |
| **Click (点击)** | 用户点击卡片 | 卡片被按下 |
| **Dwell (停留)** | 查看卡片的时间 | 卡片离开视野且停留>500ms |
| **Scroll Depth (滚动深度)** | 用户滚动的距离 | 达到 25%, 50%, 75%, 90% 里程碑 |

### 2. 智能特性

- **批量上报**: 事件批量发送（10条或每5秒）
- **离线支持**: 网络断开时自动缓存，恢复后重试
- **性能优化**: 节流处理（250ms），不影响 UI
- **可视化调试**: 实时显示追踪统计数据
- **TEST_MODE 支持**: 测试模式下模拟发送成功，不实际发送网络请求

## 技术实现

### 可见性检测

使用 `measureInWindow` API 获取准确的绝对屏幕位置：

```javascript
// useCardTracker.js
cardRef.current.measureInWindow((x, y, width, height) => {
  const vTop = analyticsService.viewportTop;
  const vBottom = analyticsService.viewportBottom;

  const isOnScreen =
    x + width > 0 &&
    x < SCREEN_WIDTH &&
    y + height > vTop &&
    y < vBottom;
});
```

### 视口边界

可见内容区域排除了重叠的 UI 元素：
- **顶部**: 渐变头部 + 地图区域 + 滑动手柄
- **底部**: BottomBar (~70px) + AnalyticsDebugPanel (~60px)

通过 `handleScrollViewLayout` 动态设置：

```javascript
// Explore.js
const handleScrollViewLayout = useCallback((event) => {
  const { y, height } = event.nativeEvent.layout;
  const BOTTOM_OVERLAY = 80;
  analyticsService.setViewportBounds(y, y + height - BOTTOM_OVERLAY);
}, []);
```

### 唯一卡片追踪

每个卡片实例使用唯一 key 追踪，以处理：
- 同一地点出现在多个区域
- 切换分类时不丢失停留数据

```javascript
// 唯一追踪 key: id_surface_rank
const trackingKey = `${cardData.id}_${surface}_${rank}`;
```

## 事件数据格式

发送到后端的事件符合 `database_design.md` 规范：

```json
{
  "rec_id": "55671",
  "ts": "2025-02-05T10:35:11Z",
  "user_id": "u0001",
  "session_id": "sess_9c6c...",
  "event": "impression",
  "entity_type": "destination",
  "entity_id": "place_123",
  "city_id": 1,
  "context": {
    "surface": "explore",
    "rank": 2,
    "algo": "deepfm"
  },
  "metrics": {
    "dwell_ms": 3200,
    "scroll_depth": 0.75
  },
  "device": {
    "ua": "iOS/15.0",
    "platform": "ios",
    "model": "iPhone 13",
    "screen": { "w": 390, "h": 844 }
  }
}
```

## 使用指南

### 基本集成（已完成）

Explore.js 已完全集成，无需额外配置即可工作。

### 查看实时数据

开发模式下，底部调试面板显示：
- 会话信息 (Session ID, User ID)
- 事件统计 (曝光、点击、停留、总计)
- 队列状态 (已发送、待发送、失败)

### 手动控制

```javascript
import analyticsService from '../utils/AnalyticsService';

// 立即刷新队列
await analyticsService.flush();

// 重置统计
analyticsService.resetStats();

// 获取当前统计
const stats = analyticsService.getStats();
```

### 在其他页面使用

```javascript
import TrackableCard from '../components/TrackableCard';
import analyticsService from '../utils/AnalyticsService';

// 初始化（通常在 App.js 中）
useEffect(() => {
  analyticsService.initialize('user_id');
}, []);

// 使用 TrackableCard
<TrackableCard
  cardData={item}
  surface="your_page_name"
  rank={index}
  isFavorite={isFavorite(item.id)}
  onToggleFavorite={handleToggleFavorite}
  onVisibilityCheck={registerVisibilityChecker}
/>
```

## 测试指南

### 1. 验证分析功能

1. 导航到 Explore 页面
2. 检查底部调试面板是否可见
3. 滚动页面并观察：
   - **Impressions**: 卡片进入视野时增加
   - **Clicks**: 点击卡片时增加
   - **Dwells**: 卡片离开视野时增加（停留>500ms）

### 2. 预期行为

| 操作 | 预期 Impressions |
|-----|-----------------|
| 页面加载（地图展开） | ~2 个卡片 |
| 页面加载（地图收起） | ~4 个卡片 |
| 向下滚动 | 每显示一行 +2-3 个卡片 |
| 横向滑动 | 每次滑动 +1-2 个卡片 |

### 3. 测试离线支持

1. 断开网络/停止后端
2. 继续使用应用（滚动、点击）
3. 观察 "Failed" 数量增加
4. 重新连接网络
5. 点击 "Flush Queue"
6. 数据应成功发送

## 生产环境配置

在生产环境隐藏调试面板：

```javascript
// Explore.js
const [showDebugPanel, setShowDebugPanel] = useState(__DEV__);
// 或
const [showDebugPanel, setShowDebugPanel] = useState(false);
```

---

**Status / 状态**: ✅ Frontend implementation complete / 前端实施完成
**Last Updated / 最后更新**: 2026-02-05
