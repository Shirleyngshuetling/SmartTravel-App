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

### 1. Tracked User Behaviors (7 Event Types)

| Event Type | Description | Trigger Condition | Signal |
|------------|-------------|-------------------|--------|
| **card_impression** | Card enters viewport | Card >= 50% visible in both dimensions | Weak positive |
| **card_dwell** | Time spent viewing card | Card leaves viewport (carries `dwell_ms`) | Medium positive |
| **marker_click** | User taps a map marker | Map marker pressed | Explicit interest |
| **tripbag_add** | User adds POI to Tripbag | Heart button tapped (add) | Strong positive |
| **tripbag_remove** | User removes POI from Tripbag | Heart button tapped (remove) | Negative |
| **filter_click** | User changes category filter | Filter chip pressed | Preference refinement |
| **scroll_depth** | How far user scrolled | Reaching 25%, 50%, 75%, 90% milestones | Engagement depth |

### 2. Smart Features

- **Batch Reporting**: Events sent in batches (10 events or every 5 seconds)
- **Offline Support**: Automatic caching when network is unavailable, retry on reconnect
- **Performance Optimized**: Throttled processing (250ms), no UI impact
- **Visual Debugging**: Real-time statistics display panel with all 7 event types
- **Always-on**: Analytics events are sent to the backend regardless of `TEST_MODE_FRONTEND` (test mode only controls mock recommendation data, not analytics)

## Technical Implementation

### Visibility Detection

Uses `measureInWindow` API for accurate absolute screen position detection with 50% visibility threshold:

```javascript
// useCardTracker.js
cardRef.current.measureInWindow((x, y, width, height) => {
  const vTop = analyticsService.viewportTop;
  const vBottom = analyticsService.viewportBottom;

  const visibleWidth = Math.min(x + width, SCREEN_WIDTH) - Math.max(x, 0);
  const visibleHeight = Math.min(y + height, vBottom) - Math.max(y, vTop);

  // >= 50% in both dimensions to count as on-screen
  const isOnScreen =
    visibleWidth >= width * 0.5 &&
    visibleHeight >= height * 0.5;
});
```

### Viewport Bounds

The visible content area excludes overlapping UI elements:
- **Top**: LinearGradient header + Map section + swipe handle
- **Bottom**: BottomBar (~70px) + AnalyticsDebugPanel (~60px)
- **Default**: `(0, 0)` — prevents premature impressions before layout is measured

Set dynamically via `handleScrollViewLayout` using `measureInWindow` for absolute coordinates:

```javascript
// Explore.js
const handleScrollViewLayout = useCallback(() => {
  if (scrollViewRef.current) {
    scrollViewRef.current.measureInWindow((x, y, width, height) => {
      const BOTTOM_OVERLAY = 80;
      analyticsService.setViewportBounds(y, y + height - BOTTOM_OVERLAY);
    });
  }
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

Events sent to `PUT /api/interactions/event` follow the `user_events` MongoDB schema (see `database_design.md` and `init_mongo.js`):

```json
{
  "ts": "2025-11-08T10:35:11Z",
  "user_id": "u0001",
  "session_id": "sess_9c6c...",
  "event": "card_dwell",
  "page": "explore",
  "entity": {
    "type": "destination",
    "id": "378493707",
    "name": "London Bridge",
    "category": "Attraction"
  },
  "ui": {
    "surface": "Attraction",
    "rank": 0,
    "scroll_depth": 0.35,
    "card_visible_pct": 0.92
  },
  "metrics": {
    "dwell_ms": 3200
  },
  "device": {
    "platform": "ios",
    "model": "iPhone 15",
    "screen": { "w": 393, "h": 852 }
  }
}
```

## Usage Guide

### Basic Integration (Already Complete)

Explore.js is fully integrated. No additional configuration needed.

### Viewing Real-time Data

In development mode, debug panel at bottom shows:
- Session Info (Session ID, User ID)
- Event Statistics (Impr, Dwell, Marker, Bag+, Bag-, Filter, Scroll, Total)
- Queue Status (Sent, Pending, Failed)
- Recent Events (last 8 events with timestamps)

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
   - **Impr**: Increases when cards enter viewport (>= 50% visible)
   - **Dwell**: Increases when cards leave viewport (after >500ms)
   - **Marker**: Increases when tapping map markers
   - **Bag+/Bag-**: Increases when adding/removing from Tripbag
   - **Filter**: Increases when changing category filter
   - **Scroll**: Increases at 25/50/75/90% scroll milestones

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

### 1. 采集的用户行为（7 种事件类型）

| 事件类型 | 描述 | 触发条件 | 信号强度 |
|---------|------|---------|---------|
| **card_impression (曝光)** | 卡片进入视野 | 卡片 >= 50% 可见 | 弱正向 |
| **card_dwell (停留)** | 查看卡片的时间 | 卡片离开视野（携带 `dwell_ms`） | 中等正向 |
| **marker_click (标记点击)** | 用户点击地图标记 | 地图标记被按下 | 明确兴趣 |
| **tripbag_add (收藏)** | 用户添加 POI 到 Tripbag | 点击收藏按钮（添加） | 强正向 |
| **tripbag_remove (取消收藏)** | 用户从 Tripbag 移除 POI | 点击收藏按钮（移除） | 负向 |
| **filter_click (筛选)** | 用户切换分类筛选 | 筛选标签被按下 | 偏好细化 |
| **scroll_depth (滚动深度)** | 用户滚动的距离 | 达到 25%, 50%, 75%, 90% 里程碑 | 参与深度 |

### 2. 智能特性

- **批量上报**: 事件批量发送（10条或每5秒）
- **离线支持**: 网络断开时自动缓存，恢复后重试
- **性能优化**: 节流处理（250ms），不影响 UI
- **可视化调试**: 实时显示所有 7 种事件类型的追踪统计数据
- **始终发送**: Analytics 事件始终发送到后端，不受 `TEST_MODE_FRONTEND` 影响（test mode 仅控制推荐数据加载）

## 技术实现

### 可见性检测

使用 `measureInWindow` API 获取绝对屏幕位置，50% 可见阈值判定：

```javascript
// useCardTracker.js
cardRef.current.measureInWindow((x, y, width, height) => {
  const vTop = analyticsService.viewportTop;
  const vBottom = analyticsService.viewportBottom;

  const visibleWidth = Math.min(x + width, SCREEN_WIDTH) - Math.max(x, 0);
  const visibleHeight = Math.min(y + height, vBottom) - Math.max(y, vTop);

  // 两个维度都 >= 50% 才算可见
  const isOnScreen =
    visibleWidth >= width * 0.5 &&
    visibleHeight >= height * 0.5;
});
```

### 视口边界

可见内容区域排除了重叠的 UI 元素：
- **顶部**: 渐变头部 + 地图区域 + 滑动手柄
- **底部**: BottomBar (~70px) + AnalyticsDebugPanel (~60px)
- **默认值**: `(0, 0)` — 防止 layout 测量前产生误判

通过 `handleScrollViewLayout` 使用 `measureInWindow` 获取绝对坐标：

```javascript
// Explore.js
const handleScrollViewLayout = useCallback(() => {
  if (scrollViewRef.current) {
    scrollViewRef.current.measureInWindow((x, y, width, height) => {
      const BOTTOM_OVERLAY = 80;
      analyticsService.setViewportBounds(y, y + height - BOTTOM_OVERLAY);
    });
  }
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

发送到 `PUT /api/interactions/event` 的事件符合 `user_events` MongoDB schema（见 `database_design.md` 和 `init_mongo.js`）：

```json
{
  "ts": "2025-11-08T10:35:11Z",
  "user_id": "u0001",
  "session_id": "sess_9c6c...",
  "event": "card_dwell",
  "page": "explore",
  "entity": {
    "type": "destination",
    "id": "378493707",
    "name": "London Bridge",
    "category": "Attraction"
  },
  "ui": {
    "surface": "Attraction",
    "rank": 0,
    "scroll_depth": 0.35,
    "card_visible_pct": 0.92
  },
  "metrics": {
    "dwell_ms": 3200
  },
  "device": {
    "platform": "ios",
    "model": "iPhone 15",
    "screen": { "w": 393, "h": 852 }
  }
}
```

## 使用指南

### 基本集成（已完成）

Explore.js 已完全集成，无需额外配置即可工作。

### 查看实时数据

开发模式下，底部调试面板显示：
- 会话信息 (Session ID, User ID)
- 事件统计 (曝光、停留、标记、收藏+、收藏-、筛选、滚动、总计)
- 队列状态 (已发送、待发送、失败)
- 最近事件 (最近 8 条事件及时间戳)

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
   - **Impr**: 卡片进入视野时增加（>= 50% 可见）
   - **Dwell**: 卡片离开视野时增加（停留>500ms）
   - **Marker**: 点击地图标记时增加
   - **Bag+/Bag-**: 添加/移除 Tripbag 收藏时增加
   - **Filter**: 切换分类筛选时增加
   - **Scroll**: 达到 25/50/75/90% 滚动里程碑时增加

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

**Status / 状态**: Frontend implementation complete / 前端实施完成
**Last Updated / 最后更新**: 2026-02-08
