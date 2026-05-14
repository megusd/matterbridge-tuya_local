# hass-localtuya Project Architecture Analysis

## Executive Summary

**hass-localtuya** is a Home Assistant custom integration for local control of Tuya-based smart devices. It enables direct communication with Tuya devices over the local network without relying on cloud APIs (though cloud support is optional). The project is written in Python and uses an async/await pattern for non-blocking operations.

**Key Repo**: https://github.com/xZetsubou/hass-localtuya (fork of rospogrigio/localtuya)

---

## 1. Directory Structure

```
custom_components/localtuya/
├── __init__.py                      # Main integration setup, platform loading
├── config_flow.py                   # Configuration UI flow
├── coordinator.py                   # TuyaDevice class - main device coordinator
├── discovery.py                     # UDP network discovery for Tuya devices
├── entity.py                        # Base entity implementation
├── diagnostics.py                   # Diagnostic data export
│
├── [Platform Implementations]
├── switch.py                        # Switch/outlet entities
├── light.py                         # Light entities
├── cover.py                         # Cover/blind entities
├── climate.py                       # Climate/thermostat entities
├── lock.py                          # Lock entities
├── fan.py                           # Fan entities
├── sensor.py                        # Sensor entities
├── binary_sensor.py                 # Binary sensor entities
├── number.py                        # Number/dimmer entities
├── select.py                        # Select/enum entities
├── vacuum.py                        # Vacuum cleaner entities
├── humidifier.py                    # Humidifier entities
├── siren.py                         # Siren/alarm entities
├── alarm_control_panel.py           # Alarm control panel
├── remote.py                        # IR remote control
│
├── core/
│   ├── pytuya/                      # Low-level Tuya protocol implementation
│   │   ├── __init__.py              # TuyaProtocol class (asyncio.Protocol)
│   │   ├── cipher.py                # AES encryption/decryption
│   │   ├── const.py                 # Protocol constants & message structures
│   │   ├── parser.py                # Binary message parsing
│   │   └── [message handling]
│   │
│   ├── cloud_api.py                 # Tuya Cloud API integration
│   ├── helpers.py                   # Utility functions, templates
│   ├── ha_entities/                 # Auto-configure device templates
│   │   ├── base.py                  # DPCode enum - all known data points
│   │   ├── sensors.py               # Sensor device templates
│   │   ├── binary_sensors.py        # Binary sensor templates
│   │   ├── switches.py              # Switch templates
│   │   ├── lights.py                # Light templates
│   │   ├── covers.py                # Cover templates
│   │   └── [device category templates]
│   │
│   └── [Other core modules]
│
├── const.py                         # Constants, enum definitions
└── manifest.json                    # Integration metadata
```

---

## 2. Key Source Files and Their Purposes

### 2.1 Core Integration Files

#### `__init__.py` - Integration Setup
- **Purpose**: Home Assistant integration entry point
- **Key Functions**:
  - `async_setup()`: Main async setup, starts device discovery service
  - `async_setup_entry()`: Sets up individual devices from config entries
  - `async_migrate_entry()`: Handles configuration version migrations
  - `async_unload_entry()`: Cleanup when unloading
- **Service Handlers**:
  - `SERVICE_SET_DP`: Service to send arbitrary DP commands
  - `SERVICE_RELOAD`: Reload integration without restarting

#### `coordinator.py` - Device Coordinator
- **Class**: `TuyaDevice` (implements `TuyaListener`)
- **Purpose**: Main wrapper around `TuyaProtocol` for individual device management
- **Key Responsibilities**:
  - Connection management (connect, reconnect, disconnect)
  - Status caching and updates
  - Event firing for status changes
  - Gateway/sub-device hierarchy handling
  - DP value subscription and publishing
- **Key Methods**:
  - `async_connect()`: Establish connection to device
  - `set_status()`: Send status updates to device
  - `set_dp()`: Set individual datapoint value
  - `status_updated()`: Callback when device status changes

#### `config_flow.py` - Configuration UI
- **Classes**: `LocaltuyaConfigFlow`, `LocalTuyaOptionsFlowHandler`
- **Purpose**: Multi-step configuration UI for adding/editing devices
- **Flows**:
  - **Initial Setup**: Cloud API credentials (region, client_id, secret, user_id)
  - **Add Device**: Discovery → Device Selection → Configuration
  - **Configure Device**: IP, Device ID, Local Key, Protocol Version
  - **Entity Setup**: Platform selection, DP mapping to entities
  - **Auto-Configure**: Cloud-based automatic entity detection
- **Key Functions**:
  - `validate_input()`: Handshake with device, detect available DPs
  - `setup_localtuya_devices()`: Bulk device setup
  - `discover_devices()`: Network discovery via UDP

#### `discovery.py` - UDP Network Discovery
- **Class**: `TuyaDiscovery` (asyncio.DatagramProtocol)
- **Purpose**: Listen for Tuya device UDP broadcasts
- **Mechanism**:
  - Listens on UDP ports 6666 (unencrypted) and 6667 (encrypted)
  - Receives encrypted broadcasts from Tuya devices
  - Decrypts using MD5 key `yGAdlopoPVldABfn`
  - Extracts device metadata (gwId, ip, version, etc.)
- **Key Methods**:
  - `start()`: Begin listening for broadcasts
  - `datagram_received()`: Handle incoming broadcast
  - `device_found()`: Process discovered device
  - `decrypt_udp()`: Decrypt device broadcast data
- **Protocol Support**: 3.1, 3.3, 3.4, 3.5 (different packet formats)

#### `entity.py` - Base Entity Class
- **Class**: `LocalTuyaEntity` (extends Home Assistant Entity)
- **Purpose**: Base class for all Tuya entity platforms
- **Features**:
  - Device status synchronization via dispatcher
  - DP value handling and transformation
  - State restoration on reconnection
  - Passive/readonly entity support

### 2.2 Protocol Implementation

#### `core/pytuya/__init__.py` - Tuya Protocol Handler
- **Class**: `TuyaProtocol` (extends asyncio.Protocol)
- **Purpose**: Low-level communication with Tuya devices
- **Key Responsibilities**:
  - TCP connection management
  - Message encoding/decoding
  - AES-128 encryption/decryption
  - Session key negotiation (for protocol 3.4+)
  - Command/response correlation
  - Heartbeat/keep-alive mechanism

**Message Types (CMDType)**:
```python
ACTIVE = 2                  # Activate device
SESS_KEY_NEG_START = 3      # Session key negotiation start (3.4+)
SESS_KEY_NEG_RESP = 4       # Session key negotiation response
CONTROL = 7                 # Send DP commands
STATUS = 8                  # Device status report
HEART_BEAT = 9              # Keep-alive heartbeat
DP_QUERY = 10               # Query device datapoints
CONTROL_NEW = 13            # New control format (3.4+)
UPDATEDPS = 18              # Request DP refresh
LAN_EXT_STREAM = 21         # Extended LAN protocol (sub-device query)
```

**Protocol Versions**:
- **3.1**: Basic protocol
- **3.2**: Behaves like 3.3 with device type 0d
- **3.3**: Mid-level, requires manual DPS setup
- **3.4/3.5**: Advanced with session key negotiation

#### `core/pytuya/const.py` - Protocol Constants
- **Message Formats**: Binary struct formats for different protocol versions
- **Packet Structure**: 
  - Prefix (0x55AA or 0x6699)
  - Sequence number, command type, length
  - Encrypted payload
  - CRC/HMAC, suffix
- **Command Type Enums**: All supported Tuya commands
- **Device Types**: "type_0a", "type_0d", "v3.4", "v3.5"
- **DPS Whitelist**: Safe datapoints for generic update requests
- **Timeouts**: 
  - HEARTBEAT_INTERVAL: 8.3 seconds
  - TIMEOUT_CONNECT: 5 seconds
  - TIMEOUT_REPLY: 5 seconds

#### `core/pytuya/cipher.py` - Encryption
- **Class**: `AESCipher`
- **Algorithm**: AES-128 in CBC mode
- **Purpose**: Encrypt/decrypt device messages
- **Key**: Derived from device's local_key (16 bytes)

---

## 3. Device Discovery Mechanism

### 3.1 UDP Broadcast Discovery

**Process**:
1. **Listener Setup**: Listen on UDP ports 6666 (unencrypted) and 6667 (encrypted)
2. **Broadcast Reception**: Tuya devices periodically broadcast their status
3. **Decryption**: 
   - If encrypted (port 6667), decrypt using MD5 hash of `yGAdlopoPVldABfn`
   - Uses AES-128-CBC with zero IV
4. **Parsing**: Extract JSON payload with device info
5. **Storage**: Cache by gateway ID (gwId)
6. **Callback**: Notify listeners of new/updated devices

**Extracted Device Info**:
```json
{
  "gwId": "device_id",           // Unique device identifier
  "ip": "192.168.1.100",         // Device IP address
  "version": "3.3",              // Protocol version
  "productKey": "...",           // Tuya product key
  "devToken": "...",             // Device token
  "name": "Device Name"          // Display name (if available)
}
```

**Packet Formats**:
- 0x55AA prefix: Protocols 3.1, 3.3
- 0x6699 prefix: Protocols 3.4, 3.5

### 3.2 Cloud-Based Discovery

Optional cloud integration enables:
- Device enumeration from Tuya Cloud
- DP code mapping and descriptions
- Device model information
- Sub-device relationships
- Local key retrieval (for manual config)

---

## 4. Device Communication Protocol

### 4.1 Connection Flow

```
1. TCP Connect to device:port (default 6668)
   ↓
2. Handshake:
   - Send ACTIVE message with protocol version
   - Wait for response
   ↓
3. (For 3.4+) Session Key Negotiation:
   - Exchange session keys using public key cryptography
   - Update local cipher with new key
   ↓
4. Device Status Query:
   - Send DP_QUERY to retrieve current state
   - Parse status response
   ↓
5. Keep-Alive Loop:
   - Send HEART_BEAT every 8.3 seconds
   - Listen for status updates
   - Handle incoming DP changes
```

### 4.2 Message Structure

**Generic Tuya Message Frame**:
```
[Prefix: 4 bytes]     0x55AA or 0x6699
[Sequence: 4 bytes]   Command sequence number
[Command: 4 bytes]    Command type (CMDType enum)
[Length: 4 bytes]     Payload length (excluding header/CRC)
[Payload: n bytes]    JSON + encryption
[CRC: 4 bytes]        Checksum or HMAC (3.4+)
[Suffix: 4 bytes]     0x55AA or 0x6699
```

**Payload Structure**:
```json
{
  "gwId": "gateway_id",
  "devId": "device_id",  // For sub-devices: use 'cid'
  "uid": "user_id",
  "t": timestamp,
  "dps": {
    "1": true,           // DP ID "1" with value true
    "2": 50,             // DP ID "2" with value 50
    "3": "color"         // DP ID "3" with value "color"
  }
}
```

### 4.3 Datapoint (DP) System

**What are DPs?**
- Tuya devices expose device functions as numbered Data Points (DPs)
- Each DP has:
  - **ID**: Numeric identifier (1-255, 100-255 for extended)
  - **Type**: Boolean, Integer, String, Enum, JSON
  - **Access**: Read, Write, or Report capability
  - **Range**: Min/max values (for numeric types)
  - **Default**: Initial value

**Common DP Ranges**:
- **1-25**: Primary device functions
- **100-110**: Extended device functions
- **Higher**: Device-specific extensions

**DP Detection**:
1. **Automatic**: Query device with `detect_available_dps()`
   - Sends DP_QUERY to ranges [2-11], [11-21], [21-31], [100-111]
   - Collects responses and builds available DP set
2. **Manual**: User specifies DP list in config
3. **Cloud-based**: Retrieve from Tuya Cloud API

### 4.4 Command Examples

**Query Device Status**:
```python
# Send DP_QUERY command
# Device responds with {"dps": {dp_id: value, ...}}
```

**Set Device State**:
```python
# Send CONTROL command with new DP values
# Request: {"dps": {"1": true, "2": 75}}
# Response: Status update acknowledgment
```

**Heartbeat**:
```python
# Send HEART_BEAT periodically
# Device responds with any pending status updates
```

---

## 5. Supported Device Types and Entities

### 5.1 Platform Support

The integration supports 17+ Home Assistant platforms (entities):

| Platform | Entity Type | Example |
|----------|------------|---------|
| **switch** | on/off control | Smart outlet, bulbs |
| **light** | RGB lights | Color bulbs, addressable strips |
| **climate** | Thermostat | Smart thermostat, AC unit |
| **cover** | Blinds/shutters | Smart blinds, garage door |
| **fan** | Speed control | Ceiling fan, air purifier |
| **sensor** | Numeric values | Temperature, power consumption |
| **binary_sensor** | On/off states | Motion, door/window sensors |
| **number** | Slider control | Brightness, volume, temperature |
| **select** | Option picker | Mode, preset selection |
| **lock** | Door lock control | Smart locks |
| **alarm_control_panel** | Security system | Alarm panels |
| **remote** | IR commands | IR remotes |
| **vacuum** | Vacuum operations | Robot vacuum control |
| **humidifier** | Humidity control | Humidifier devices |
| **siren** | Alarm/siren | Siren/alarm trigger |
| **button** | Trigger action | Momentary actions |

### 5.2 Device Category Templates

Auto-configuration uses device categories from Tuya Cloud:

**Examples of Categories**:
```
"bj"   - Bulb device
"zf"   - Switch/outlet
"clkg" - Clock
"cobj" - CO detector
"qt"   - EV Charger
"gc"   - Garage door opener
"hps"  - Human presence sensor
"yltj" - Temperature/humidity sensor
"wsdcg"- Water leak detector
"gcj"  - Lawn mower
```

**Per-Category Entity Definitions**:
- Located in `core/ha_entities/[platform].py`
- Defines DPs, device classes, icons for each category
- Example:
  ```python
  SWITCHES["bj"] = (
      LocalTuyaEntity(id=DPCode.SWITCH_LED, name="LED"),
      LocalTuyaEntity(id=DPCode.LIGHT_MODE, name="Mode"),
  )
  ```

---

## 6. Configuration Format

### 6.1 Integration-Level Config

```yaml
# Via GUI (config_flow.py)
Region: "eu", "us", "cn", etc.
Client ID: "OAuth2 client ID"
Client Secret: "OAuth2 secret"
User ID: "Tuya cloud user ID"
No Cloud: false (or true to skip cloud setup)
```

### 6.2 Device Configuration

```python
{
    "device_id": "07123456789abcdef012",  # Tuya device ID
    "host": "192.168.1.100",              # Device IP address
    "local_key": "abcdef0123456789",      # 16-byte encryption key
    "friendly_name": "Living Room Light", # Display name
    "protocol_version": "3.3",            # Protocol: "auto", "3.1", "3.3", "3.4", "3.5"
    "enable_debug": false,                # Enable debug logging
    "scan_interval": 30,                  # Status poll interval (seconds)
    "manual_dps": "1,2,3",                # Manually specify DPs if detection fails
    "reset_dpids": "5",                   # DPs requiring reset before query
    "node_id": null,                      # Sub-device node ID (if gateway sub-device)
    "device_sleep_time": 0,               # Sleep mode detection interval
    
    "entities": [
        {
            "id": "1",                    # DP ID
            "friendly_name": "Power",
            "platform": "switch",
            "entity_category": "control",
            "device_class": "outlet"
        }
    ]
}
```

### 6.3 Entity Configuration

```python
{
    "id": "1",                            # DP identifier
    "platform": "switch",                 # Home Assistant platform
    "friendly_name": "Main Switch",       # Display name
    "entity_category": "control",         # "control", "config", "diagnostic"
    "device_class": "outlet",             # Platform-specific class
    "icon": "mdi:lightbulb",              # MDI icon
    "state_on": "true,1,on",              # Values representing "on" state
    "passive_entity": false,              # Read-only (no commands sent)
    "restore_on_reconnect": true,         # Restore previous state
    "min_value": 0,                       # Numeric range (sensors)
    "max_value": 255,
    "step_size": 1,
    "unit_of_measurement": "%",           # Unit (sensor)
    "custom_configs": {                   # Platform-specific configs
        "power": {"multiply": 0.1}
    }
}
```

---

## 7. Key APIs and Classes

### 7.1 Main Classes

#### TuyaDevice (coordinator.py)
```python
class TuyaDevice(TuyaListener, ContextualLogger):
    """Wrapper around TuyaProtocol for device management."""
    
    # Connection
    async def async_connect() -> None
    async def _make_connection() -> None
    async def close() -> None
    
    # State management
    async def set_status() -> None
    async def set_dp(state, dp_index) -> None
    async def set_dps(states) -> None
    
    # Properties
    @property
    def connected: bool
    @property
    def is_connecting: bool
    @property
    def is_subdevice: bool
    
    # Callbacks
    def status_updated(status: dict) -> None
    def disconnected(exc="") -> None
    def subdevice_state_updated(state: SubdeviceState) -> None
```

#### TuyaProtocol (core/pytuya/__init__.py)
```python
class TuyaProtocol(asyncio.Protocol, ContextualLogger):
    """Asyncio protocol for Tuya TCP communication."""
    
    # Connection
    async def connect(...) -> TuyaProtocol
    async def close() -> None
    
    # Commands
    async def exchange(command, dps, nodeID) -> dict
    async def status(cid=None) -> dict
    async def set_dp(value, dp_index, cid=None) -> bool
    async def set_dps(dps, cid=None) -> bool
    async def heartbeat() -> dict
    
    # Discovery
    async def detect_available_dps(cid=None) -> dict
    async def subdevices_query() -> dict
    
    # Session management
    async def _negotiate_session_key() -> bool
    
    # Encryption
    def _encode_message(msg: MessagePayload) -> bytes
    def _decode_payload(payload: bytes) -> dict
```

#### TuyaDiscovery (discovery.py)
```python
class TuyaDiscovery(asyncio.DatagramProtocol):
    """UDP listener for Tuya device broadcasts."""
    
    async def start() -> None
    def close() -> None
    def datagram_received(data, addr) -> None
    def device_found(device: dict) -> None
```

#### TuyaCloudApi (core/cloud_api.py)
```python
class TuyaCloudApi:
    """Tuya Cloud API client."""
    
    async def async_connect() -> bool
    async def async_get_devices_list(force_update=False) -> dict
    async def async_get_device_functions(device_id) -> dict
    async def async_get_device_specifications(device_id) -> dict
    async def async_get_devices_dps_query() -> str
```

### 7.2 Message Types

#### MessagePayload
```python
@dataclass
class MessagePayload:
    cmd: int                # Command type
    payload: bytes          # Encrypted data
```

#### TuyaMessage
```python
@dataclass
class TuyaMessage:
    seqno: int              # Sequence number
    cmd: int                # Command type
    retcode: int            # Return code
    payload: bytes          # Decrypted data
    crc: int                # Checksum
    crc_good: bool
    prefix: int             # 0x55AA or 0x6699
    iv: bool                # Initialization vector flag
```

#### SubdeviceState (enum)
```python
class SubdeviceState(IntEnum):
    ONLINE = 1
    OFFLINE = 2
    ABSENT = 3              # Not reported by gateway
```

### 7.3 Constants

#### DPCode Enumeration
```python
class DPCode(StrEnum):
    """All known Tuya datapoint codes."""
    # Hundreds of codes like:
    SWITCH_LED = "switch_led"
    LIGHT_MODE = "light_mode"
    TEMPERATURE = "va_temperature"
    POWER = "power"
    VOLTAGE = "voltage"
    CURRENT = "current"
    # ... and many more
```

#### CMDType Enumeration
```python
class CMDType(IntEnum):
    """Tuya protocol commands."""
    ACTIVE = 2
    SESS_KEY_NEG_START = 3
    CONTROL = 7
    STATUS = 8
    HEART_BEAT = 9
    DP_QUERY = 10
    CONTROL_NEW = 13
    UPDATEDPS = 18
    LAN_EXT_STREAM = 21
    # ... more commands
```

---

## 8. Architecture Patterns

### 8.1 Async Pattern
- **Event Loop**: Uses Python asyncio for concurrency
- **Dispatcher**: Home Assistant dispatcher for inter-entity communication
- **Callbacks**: Listener pattern for status updates
- **Non-blocking**: All I/O operations are async

### 8.2 Device Hierarchy
```
ConfigEntry
├── TuyaDevice (Gateway)
│   ├── Entity 1 (Switch)
│   ├── Entity 2 (Sensor)
│   └── TuyaDevice (Sub-device via node_id)
│       └── Entity 3 (Remote)
└── TuyaDevice (Standalone)
    ├── Entity A
    └── Entity B
```

### 8.3 Message Flow

**Sending Command**:
```
Entity.turn_on()
  ↓
LocalTuyaEntity._async_turn_on()
  ↓
TuyaDevice.set_dp(value, dp_index)
  ↓
TuyaProtocol.set_dps({"dp_id": value})
  ↓
Encode → Encrypt → Send TCP
```

**Receiving Update**:
```
Receive TCP data
  ↓
TuyaProtocol.data_received()
  ↓
MessageDispatcher.add_data()
  ↓
Parse message → Decrypt payload
  ↓
Dispatch to listeners
  ↓
TuyaDevice.status_updated()
  ↓
Fire dispatcher signal
  ↓
Entity receives update → update_ha_state()
```

---

## 9. Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    Home Assistant                           │
│  ┌────────────────────────────────────────────────────────┐ │
│  │         ConfigEntry (Integration Instance)            │ │
│  │  ┌──────────────────────────────────────────────────┐ │ │
│  │  │  TuyaDevice (Device Coordinator)                 │ │ │
│  │  │  ├─ TuyaProtocol (TCP Connection)               │ │ │
│  │  │  │  ├─ MessageDispatcher (Message routing)      │ │ │
│  │  │  │  └─ AESCipher (Encryption)                   │ │ │
│  │  │  ├─ Entities (Switch, Light, Sensor, etc)      │ │ │
│  │  │  └─ Status cache                                │ │ │
│  │  └──────────────────────────────────────────────────┘ │ │
│  │  ┌──────────────────────────────────────────────────┐ │ │
│  │  │  TuyaDiscovery (UDP Listener)                   │ │ │
│  │  │  └─ Listens on ports 6666, 6667               │ │ │
│  │  └──────────────────────────────────────────────────┘ │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
           ↓ TCP 6668 (Commands)         ↓ UDP 6666/6667 (Broadcasts)
┌─────────────────────────────────────────────────────────────┐
│           Tuya Device (Local Network)                       │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  Device ID: 07123456789abcdef012                       │ │
│  │  IP: 192.168.1.100                                     │ │
│  │  Protocol: 3.3/3.4/3.5                                │ │
│  │  ┌──────────────────────────────────────────────────┐ │ │
│  │  │  Datapoints (DP):                               │ │ │
│  │  │  ├─ DP 1: Power (boolean)                       │ │ │
│  │  │  ├─ DP 2: Brightness (0-255)                    │ │ │
│  │  │  ├─ DP 3: Color (enum)                          │ │ │
│  │  │  └─ ... more DPs                                │ │ │
│  │  └──────────────────────────────────────────────────┘ │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
           ↕ Optional Cloud Sync
┌─────────────────────────────────────────────────────────────┐
│           Tuya Cloud (Optional)                             │
│  ├─ Device registry                                         │
│  ├─ DP code mappings                                        │
│  ├─ Device specifications                                   │
│  └─ Sub-device relationships                                │
└─────────────────────────────────────────────────────────────┘
```

---

## 10. Connection & Handshake Sequence

### 10.1 Initial Connection (Protocol 3.3)

```
Client                          Device
  │                               │
  ├──────── TCP Connect ──────────>
  │                               │
  ├─ Send ACTIVE message ────────>
  │  {gwId, devId, ts, ...}       │
  │                               │
  <──── ACTIVE Response ──────────┤
  │  {error_code}                 │
  │                               │
  ├─ Send DP_QUERY ──────────────>
  │  {dps: [1,2,3,...]}           │
  │                               │
  <──── STATUS Report ────────────┤
  │  {dps: {1: true, 2: 50}}     │
  │                               │
  ├─ Start Keep-alive Loop ──────>
  │  HEART_BEAT every 8.3s        │
  │                               │
  <──── Updates (async) ──────────┤
  │  {dps: {1: false, ...}}       │
```

### 10.2 Connection with Session Key (Protocol 3.4+)

```
After ACTIVE acknowledgment:

  ├─ Send SESS_KEY_NEG_START ────>
  │  {local_nonce, ...}           │
  │                               │
  <──── SESS_KEY_NEG_RESP ───────┤
  │  {remote_nonce, encrypted_key}
  │                               │
  ├─ Derive session key ──────────┤
  │  (using both nonces)          │
  │                               │
  ├─ Send SESS_KEY_NEG_FINISH ───>
  │  (with session key)           │
  │                               │
  <──── Acknowledgment ───────────┤
  │                               │
  [Rest of communication encrypted with session key]
```

---

## 11. Configuration Flow UI Steps

1. **Initial Setup**
   - Input Tuya Cloud credentials (region, client_id, secret, user_id)
   - Or skip cloud setup

2. **Discover/Add Device**
   - Optionally scan local network for devices
   - Or manually enter device details

3. **Device Configuration**
   - Select device from discovered/cloud list
   - Enter IP, Device ID, Local Key
   - Select protocol version (auto-detect available)
   - Optional: Enable debug, set scan interval

4. **Handshake & DP Detection**
   - System connects to device
   - Validates credentials
   - Detects available datapoints

5. **Entity Configuration**
   - Auto-configure if cloud data available
   - Or manually map DPs to Home Assistant entities
   - Configure per-entity settings (device class, unit, etc.)

6. **Save Configuration**
   - Store in Home Assistant config entry
   - Device appears in Integrations UI

---

## 12. Advanced Features

### 12.1 Sub-Devices (Gateway Architecture)
- Gateways report child devices via `LAN_EXT_STREAM` command
- Sub-devices identified by `node_id` (cid)
- Communication routed through gateway
- Separate connection per device type

### 12.2 Auto-Configuration
- Uses Tuya Cloud API to fetch device category
- Maps category to pre-configured entity templates
- Reduces manual DP mapping
- Requires valid cloud API setup

### 12.3 Template System
- YAML-based templates for common device patterns
- Located in `core/ha_entities/[platform].py`
- Reusable across similar devices
- Can be customized and exported

### 12.4 Debug & Diagnostics
- Per-device debug logging
- Diagnostic data export (device config, status, DPs)
- Error tracking and reconnection logic
- Performance monitoring (heartbeat timing)

---

## 13. Protocol Differences Across Versions

| Feature | 3.1 | 3.2 | 3.3 | 3.4 | 3.5 |
|---------|-----|-----|-----|-----|-----|
| **Packet Prefix** | 55AA | 55AA | 55AA | 6699 | 6699 |
| **Encryption** | AES CBC | AES CBC | AES CBC | AES CBC | AES CBC |
| **Session Key** | No | No | No | Yes | Yes |
| **Heartbeat** | Required | Required | Required | Required | Required |
| **DP Query** | DP_QUERY (10) | Type 0d | Type 0d | DP_QUERY_NEW (16) | DP_QUERY_NEW (16) |
| **Control** | CONTROL (7) | CONTROL (7) | CONTROL (7) | CONTROL_NEW (13) | CONTROL_NEW (13) |
| **Device Type** | type_0a | type_0d | type_0a | v3.4 | v3.5 |
| **Handshake** | Simple | Simple | Simple | Complex (key neg) | Complex (key neg) |

---

## 14. Error Handling & Reconnection

### 14.1 Connection Failures
- **Timeout**: 5-second connection timeout
- **Invalid Local Key**: Detection via handshake failure
- **Host Unreachable**: Network-level errors
- **Protocol Mismatch**: Try alternative protocol versions

### 14.2 Reconnection Strategy
- Exponential backoff on failures
- Automatic retry every 5 seconds (configurable)
- Cloud local_key update if available
- Entity state restoration on reconnection

### 14.3 Heartbeat Monitoring
- Missing 2 consecutive heartbeats → timeout
- Graceful disconnection and reconnection
- Triggers entity unavailable state

---

## 15. Security Considerations

- **Local Key**: 16-byte encryption key (obtained from Tuya Cloud)
- **AES-128 CBC**: Industry-standard encryption
- **Session Keys** (3.4+): Negotiated per connection for additional security
- **No Cloud Dependency**: Works without internet after initial setup
- **Device ID**: Public identifier (not sensitive)
- **Network**: Requires local network access to devices

---

## Summary

**hass-localtuya** is a sophisticated Home Assistant integration providing:

1. **Direct Local Control**: TCP communication with Tuya devices without cloud dependency
2. **Protocol Flexibility**: Support for multiple Tuya protocol versions (3.1-3.5)
3. **Comprehensive Device Support**: 15+ entity platforms covering most smart home device types
4. **Intelligent Discovery**: UDP-based network scanning with optional cloud fallback
5. **Extensible Architecture**: Template system for device auto-configuration
6. **Robust Communication**: Async message handling, session keys, heartbeats, and reconnection
7. **Home Assistant Integration**: Native entity support, custom services, diagnostics

The codebase demonstrates professional Python engineering with proper async/await patterns, error handling, and layered architecture separating concerns (protocol, coordination, entities, UI).
