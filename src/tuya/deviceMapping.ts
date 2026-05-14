/**
 * Device type mappings from Tuya to Matterbridge Matter devices
 */

import { MatterbridgeEndpoint, onOffLight, onOffOutlet, temperatureSensor, dimmableLight } from 'matterbridge';

export interface TuyaDeviceMapping {
  deviceType: string;
  category: string;
  matterDefinitions: any[];
  clusters: string[];
  description: string;
}

/**
 * Tuya device category to Matter device mapping
 */
export const DEVICE_MAPPINGS: Record<string, TuyaDeviceMapping> = {
  // Switches and outlets
  switch: {
    deviceType: 'OnOffLight',
    category: 'switch',
    matterDefinitions: [onOffLight],
    clusters: ['OnOff'],
    description: 'Smart Switch',
  },
  outlet: {
    deviceType: 'OnOffLight',
    category: 'outlet',
    matterDefinitions: [onOffOutlet],
    clusters: ['OnOff'],
    description: 'Smart Outlet',
  },
  'socket': {
    deviceType: 'OnOffLight',
    category: 'outlet',
    matterDefinitions: [onOffOutlet],
    clusters: ['OnOff'],
    description: 'Smart Socket',
  },

  // Lights
  light: {
    deviceType: 'DimmableLight',
    category: 'light',
    matterDefinitions: [dimmableLight],
    clusters: ['OnOff', 'LevelControl'],
    description: 'Dimmable Light',
  },
  'color-light': {
    deviceType: 'ColorLight',
    category: 'light',
    matterDefinitions: [dimmableLight], // Simplified for now
    clusters: ['OnOff', 'LevelControl', 'ColorControl'],
    description: 'Color Light',
  },
  'rgb-light': {
    deviceType: 'ColorLight',
    category: 'light',
    matterDefinitions: [dimmableLight],
    clusters: ['OnOff', 'LevelControl', 'ColorControl'],
    description: 'RGB Light',
  },

  // Sensors
  'temperature': {
    deviceType: 'TemperatureSensor',
    category: 'sensor',
    matterDefinitions: [temperatureSensor],
    clusters: ['TemperatureMeasurement'],
    description: 'Temperature Sensor',
  },
  'humidity': {
    deviceType: 'HumiditySensor',
    category: 'sensor',
    matterDefinitions: [temperatureSensor], // Use as placeholder
    clusters: ['RelativeHumidityMeasurement'],
    description: 'Humidity Sensor',
  },
  'motion': {
    deviceType: 'MotionSensor',
    category: 'sensor',
    matterDefinitions: [temperatureSensor],
    clusters: ['OccupancySensing'],
    description: 'Motion Sensor',
  },
  'door': {
    deviceType: 'ContactSensor',
    category: 'sensor',
    matterDefinitions: [temperatureSensor],
    clusters: ['BooleanState'],
    description: 'Door/Window Sensor',
  },

  // Covers and blinds
  'cover': {
    deviceType: 'WindowCovering',
    category: 'cover',
    matterDefinitions: [onOffLight], // Placeholder
    clusters: ['WindowCovering'],
    description: 'Window Covering',
  },
  'blind': {
    deviceType: 'WindowCovering',
    category: 'cover',
    matterDefinitions: [onOffLight],
    clusters: ['WindowCovering'],
    description: 'Blind',
  },
  'curtain': {
    deviceType: 'WindowCovering',
    category: 'cover',
    matterDefinitions: [onOffLight],
    clusters: ['WindowCovering'],
    description: 'Curtain',
  },

  // Climate
  'thermostat': {
    deviceType: 'Thermostat',
    category: 'climate',
    matterDefinitions: [onOffLight],
    clusters: ['Thermostat', 'TemperatureMeasurement'],
    description: 'Thermostat',
  },
  'ac': {
    deviceType: 'Thermostat',
    category: 'climate',
    matterDefinitions: [onOffLight],
    clusters: ['Thermostat', 'FanControl'],
    description: 'Air Conditioner',
  },
};

/**
 * Common Tuya device categories based on device IDs/names
 */
export const TUYA_CATEGORIES = {
  // Switches
  'switch': 'switch',
  'qs': 'switch',
  'kj': 'switch', // Curtain switch
  'tl': 'switch', // Toilet light
  'ms': 'switch', // Media switch
  'mp': 'switch', // Multi-plug

  // Outlets
  'outlet': 'outlet',
  'socket': 'outlet',
  'pl': 'outlet', // Plug

  // Lights
  'light': 'light',
  'dl': 'light', // Dimmable light
  'xd': 'light', // Tuya Xd light
  'rgbl': 'color-light',
  'rgbw': 'color-light',

  // Sensors
  'temp': 'temperature',
  'humi': 'humidity',
  'pir': 'motion',
  'contact': 'door',

  // Covers
  'cover': 'cover',
  'blind': 'blind',
  'curtain': 'curtain',

  // Climate
  'wk': 'thermostat',
  'ac': 'ac',
};

/**
 * Get device mapping from category
 */
export function getDeviceMapping(category: string): TuyaDeviceMapping | undefined {
  // Try direct match first
  if (DEVICE_MAPPINGS[category]) {
    return DEVICE_MAPPINGS[category];
  }

  // Try fuzzy matching
  for (const [key, mapping] of Object.entries(DEVICE_MAPPINGS)) {
    if (category.toLowerCase().includes(key) || key.includes(category.toLowerCase())) {
      return mapping;
    }
  }

  return undefined;
}

/**
 * Guess category from Tuya device ID
 */
export function guessCategoryFromDeviceId(deviceId: string): string | undefined {
  const lowerId = deviceId.toLowerCase();

  for (const [pattern, category] of Object.entries(TUYA_CATEGORIES)) {
    if (lowerId.includes(pattern)) {
      return category;
    }
  }

  return undefined;
}

/**
 * Get datapoint definitions for a device category
 */
export interface DataPointDefinition {
  dp: number;
  name: string;
  type: 'bool' | 'int' | 'str' | 'enum';
  range?: [number, number];
  enum?: string[];
  description: string;
}

export const DATAPOINT_SPECS: Record<string, Record<number, DataPointDefinition>> = {
  'switch': {
    1: {
      dp: 1,
      name: 'power',
      type: 'bool',
      description: 'Main power switch',
    },
    2: {
      dp: 2,
      name: 'indicator_light',
      type: 'bool',
      description: 'Indicator light',
    },
  },
  'light': {
    1: {
      dp: 1,
      name: 'power',
      type: 'bool',
      description: 'Light power',
    },
    2: {
      dp: 2,
      name: 'level',
      type: 'int',
      range: [0, 255],
      description: 'Light brightness (0-255)',
    },
    3: {
      dp: 3,
      name: 'color_temp',
      type: 'int',
      range: [0, 1000],
      description: 'Color temperature',
    },
  },
  'temperature': {
    1: {
      dp: 1,
      name: 'temperature',
      type: 'int',
      range: [-40, 85],
      description: 'Temperature in Celsius * 10',
    },
  },
  'cover': {
    1: {
      dp: 1,
      name: 'position',
      type: 'int',
      range: [0, 100],
      description: 'Cover position percentage',
    },
    2: {
      dp: 2,
      name: 'control',
      type: 'enum',
      enum: ['open', 'stop', 'close'],
      description: 'Cover control command',
    },
  },
};

/**
 * Get datapoint specs for category
 */
export function getDataPointSpecs(category: string): Record<number, DataPointDefinition> {
  return DATAPOINT_SPECS[category] || {};
}
