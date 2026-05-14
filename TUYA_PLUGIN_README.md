# Matterbridge Tuya Local Plugin

This is a Matterbridge plugin that provides local control of Tuya smart devices without requiring cloud connectivity.

## Features

- **Local Control**: Communicate directly with Tuya devices on your local network
- **Multiple Device Types**: Support for switches, outlets, lights, sensors, covers, and more
- **Device Discovery**: Automatically discover Tuya devices via UDP broadcasts
- **Matter Protocol**: Expose devices via the Matter protocol for interoperability
- **Encryption**: Support for Tuya protocol versions 3.1 through 3.5 with AES-128 encryption

## Architecture

The plugin is organized into the following modules:

### Core Modules

- **`src/tuya/protocol.ts`** - Low-level Tuya protocol implementation
  - Handles TCP communication with Tuya devices
  - Supports encryption/decryption (AES-128 CBC)
  - Implements command types and datapoint handling
  - CRC32 checksum calculation

- **`src/tuya/discovery.ts`** - Device discovery via UDP
  - Listens for Tuya device broadcasts (ports 6666/6667)
  - Decrypts discovery messages
  - Extracts device ID, IP, protocol version

- **`src/tuya/device.ts`** - High-level device management
  - `TuyaDevice` class - Manages a single device
  - `TuyaDevicePool` class - Manages multiple devices
  - Status polling and datapoint updates
  - Event emission for device changes

- **`src/tuya/deviceMapping.ts`** - Device type mappings
  - Maps Tuya device categories to Matter device types
  - Defines datapoint specifications for each category
  - Supports switches, outlets, lights, sensors, covers, thermostats

- **`src/module.ts`** - Main Matterbridge plugin
  - Platform initialization and device registration
  - Creation of Matter endpoints
  - Event handling and status synchronization

## Supported Device Types

| Tuya Category | Matter Device Type | Clusters |
|---|---|---|
| switch | OnOffLight | OnOff |
| outlet | OnOffLight | OnOff |
| light | DimmableLight | OnOff, LevelControl |
| color-light | ColorLight | OnOff, LevelControl, ColorControl |
| temperature | TemperatureSensor | TemperatureMeasurement |
| humidity | HumiditySensor | RelativeHumidityMeasurement |
| motion | MotionSensor | OccupancySensing |
| door | ContactSensor | BooleanState |
| cover | WindowCovering | WindowCovering |
| thermostat | Thermostat | Thermostat, TemperatureMeasurement |

## Configuration

The plugin is configured via the `matterbridge-tuya_local.config.json` file:

```json
{
  "name": "matterbridge-tuya_local",
  "type": "DynamicPlatform",
  "whiteList": [],
  "blackList": [],
  "debug": false,
  "unregisterOnShutdown": false,
  "autoDiscover": true,
  "autoDiscoverTimeout": 10000,
  "devices": [
    {
      "id": "device_id_here",
      "ip": "192.168.1.100",
      "localKey": "local_key_here",
      "protocolVersion": "3.3",
      "name": "My Device"
    }
  ]
}
```

### Configuration Options

- **whiteList**: Only include devices with these IDs (empty = all devices)
- **blackList**: Exclude devices with these IDs
- **autoDiscover**: Automatically discover devices (requires proper configuration)
- **autoDiscoverTimeout**: Duration in ms for device discovery
- **debug**: Enable debug logging
- **unregisterOnShutdown**: Unregister all devices when plugin shuts down
- **devices**: Array of manually configured devices

## Device Configuration

To add a device manually, you need:

1. **Device ID** (`id`) - Found in Tuya app or on device label
2. **IP Address** (`ip`) - Device's local network IP
3. **Local Key** (`localKey`) - Can be extracted from Tuya app or found via debugging
4. **Protocol Version** (`protocolVersion`) - Usually 3.3 or 3.5

## Protocol Details

### Tuya Protocol Versions

- **3.1-3.2**: Minimal encryption (XOR based)
- **3.3**: AES-128 CBC encryption
- **3.4-3.5**: Enhanced with session key negotiation

### Message Format

```
Header (4 bytes): 0x000055aa
Length (4 bytes): Payload length + 8
Command (1 byte): Command type
Sequence (2 bytes): Message sequence number
Padding (3 bytes): 00 00 00
Payload (variable): Encrypted/unencrypted data
CRC32 (4 bytes): Message checksum
Footer (4 bytes): 0x0000aa55
```

### Datapoints (DP)

Each device has multiple datapoints (DP) that represent different functions:
- DP 1: Usually main power switch
- DP 2: Usually brightness/level
- DP 3-255: Device-specific functions

## Development

### Building

```bash
npm run build
```

### Testing

```bash
npm run test
```

### Development Mode

```bash
npm run watch
```

## Adding New Device Types

1. Add device category to `DEVICE_MAPPINGS` in `deviceMapping.ts`
2. Define datapoint specifications in `DATAPOINT_SPECS`
3. Add category patterns to `TUYA_CATEGORIES` for auto-detection
4. Implement endpoint creation logic in `module.ts`

## Troubleshooting

### Device Not Discovered

- Ensure device is powered on and connected to same network
- Check that UDP ports 6666/6667 are not blocked by firewall
- Verify device supports local mode

### Cannot Connect to Device

- Verify IP address is correct
- Check that local key is correct
- Confirm protocol version matches device
- Ensure device is not already connected to another controller

### Datapoints Not Updating

- Enable debug logging to see incoming/outgoing messages
- Verify datapoint numbers match device specifications
- Check device is not in standby mode

## Security Considerations

- Local keys should be kept secure
- Device IPs and keys should not be shared
- Consider using VPN or firewalls to restrict access
- No data is sent to cloud servers unless explicitly configured

## References

- [Tuya Protocol Documentation](https://developer.tuya.com/)
- [Matterbridge Documentation](https://github.com/Luligu/matterbridge)
- [Local Tuya Project](https://github.com/xZetsubou/hass-localtuya)
- [Matter Protocol Specification](https://csa-iot.org/matter-specification/)

## License

Apache 2.0

## Contributing

Contributions are welcome! Please follow the existing code style and add tests for new features.
