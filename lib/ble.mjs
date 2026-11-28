const errors = {
  10000: '请先初始化蓝牙', 10001: '蓝牙不可用，请打开系统蓝牙并检查权限',
  10002: '找不到设备', 10003: '连接失败', 10004: '找不到服务',
  10005: '找不到特征值', 10006: '设备已断开', 10007: '特征值不支持此操作',
  10009: '此设备不支持低功耗蓝牙', 10011: '设备需要配对',
  10012: '操作超时，请重试',
}

export function bleMessage(error) {
  const message = error?.errMsg || error?.message || ''
  if (/denied|permission|authorize|auth deny/i.test(message)) return '未获得蓝牙权限，请在系统设置中授权'
  return errors[error?.errCode] || message || '蓝牙操作失败'
}

export function hexBuffer(text) {
  const hex = String(text).replace(/\s/g, '')
  if (!/^(?:[0-9a-fA-F]{2}){1,20}$/.test(hex)) throw new Error('请输入 1–20 字节的十六进制数据')
  return Uint8Array.from(hex.match(/../g), byte => parseInt(byte, 16)).buffer
}

export function bufferHex(buffer) {
  return Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, '0')).join(' ').toUpperCase()
}

const eventHubs = new WeakMap()
function subscribe(api, name, callback) {
  if (typeof api['on' + name] !== 'function') return () => {}
  if (!eventHubs.has(api)) eventHubs.set(api, new Map())
  const hub = eventHubs.get(api)
  if (!hub.has(name)) {
    const subscribers = new Set()
    const dispatch = value => subscribers.forEach(fn => fn(value))
    api['on' + name](dispatch)
    hub.set(name, { subscribers, dispatch })
  }
  const { subscribers, dispatch } = hub.get(name)
  subscribers.add(callback)
  return () => {
    subscribers.delete(callback)
    const off = api['off' + name]
    if (!subscribers.size && typeof off === 'function') {
      try {
        off.call(api, dispatch)
        hub.delete(name)
      } catch {
        // Keep one inert dispatcher if the runtime cannot unregister.
      }
    }
  }
}

export function createBleSession(api, update, { scanMs = 12000, requestMs = 10000 } = {}) {
  let active = false, ready = false, scanning = false, timer
  let epoch = 0, connecting = '', connected = '', unsubscribers = []
  let devices = new Map(), characteristics = [], message = '等待扫描', value = ''
  const emit = () => update({ scanning, connected, characteristics, message, value,
    devices: [...devices.values()] })
  const call = (name, args = {}, late) => new Promise((resolve, reject) => {
    if (typeof api[name] !== 'function') {
      reject(new Error('当前平台不支持此蓝牙操作'))
      return
    }
    let expired = false
    const timeout = setTimeout(() => {
      expired = true
      reject(new Error('蓝牙操作超时，请重试'))
    }, requestMs)
    try {
      api[name]({ ...args, success: result => {
        clearTimeout(timeout)
        if (expired) late?.()
        else resolve(result || {})
      }, fail: error => { clearTimeout(timeout); reject(error) } })
    } catch (error) {
      clearTimeout(timeout)
      reject(error)
    }
  })
  const attempt = (name, args) => call(name, args).catch(() => {})
  const current = token => active && epoch === token

  function watch() {
    if (unsubscribers.length) return
    unsubscribers = [
      subscribe(api, 'BluetoothDeviceFound', ({ devices: found }) => {
        if (!active || !scanning) return
        for (const device of found || []) {
          if (device.deviceId) devices.set(device.deviceId, device)
        }
        emit()
      }),
      subscribe(api, 'BluetoothAdapterStateChange', event => {
        if (!active || event.available !== false) return
        ready = scanning = false
        connected = connecting = ''
        characteristics = []
        value = ''
        clearTimeout(timer)
        message = errors[10001]
        emit()
      }),
      subscribe(api, 'BLEConnectionStateChange', event => {
        if (active && event.deviceId === connected && !event.connected) {
          connected = ''
          characteristics = []
          value = ''
          message = '设备已断开'
          emit()
        }
      }),
      subscribe(api, 'BLECharacteristicValueChange', event => {
        if (active && connected && event.deviceId === connected && event.value instanceof ArrayBuffer) {
          value = [event.serviceId, event.characteristicId, bufferHex(event.value)].filter(Boolean).join(' · ')
          emit()
        }
      }),
    ]
  }

  async function stop() {
    clearTimeout(timer)
    if (!scanning) return
    await call('stopBluetoothDevicesDiscovery')
    scanning = false
    message = devices.size ? '扫描已停止' : '未发现设备'
    if (active) emit()
  }

  async function start() {
    if (scanning) return
    active = true
    const token = epoch
    watch()
    if (!ready) {
      await call('openBluetoothAdapter', {}, () => attempt('closeBluetoothAdapter'))
      if (!current(token)) {
        await attempt('closeBluetoothAdapter')
        return
      }
      ready = true
    }
    devices = new Map()
    scanning = true
    message = '正在扫描'
    emit()
    try {
      await call('startBluetoothDevicesDiscovery', {}, () => attempt('stopBluetoothDevicesDiscovery'))
      if (!current(token)) {
        await attempt('stopBluetoothDevicesDiscovery')
        return
      }
      timer = setTimeout(() => stop().catch(error => {
        if (current(token)) { message = bleMessage(error); emit() }
      }), scanMs)
    } catch (error) {
      scanning = false
      throw error
    }
  }

  async function disconnect() {
    if (!connected) return
    const id = connected
    await call('closeBLEConnection', { deviceId: id })
    if (connected === id) connected = ''
    characteristics = []
    value = ''
    message = '设备已断开'
    if (active) emit()
  }

  async function connect(id) {
    if (!active || !ready || !devices.has(id)) throw new Error('请先扫描并选择设备')
    if (connected === id || connecting) return
    const token = epoch
    await stop()
    if (!current(token)) return
    if (connected) await disconnect()
    if (!current(token)) return
    const params = { deviceId: id }
    connecting = id
    try {
      await call('createBLEConnection', { ...params, timeout: Math.min(requestMs, 8000) },
        () => attempt('closeBLEConnection', params))
      if (!current(token)) {
        await attempt('closeBLEConnection', params)
        return
      }
      connected = id
      message = '已连接，正在读取服务'
      emit()
      const { services = [] } = await call('getBLEDeviceServices', params)
      const result = []
      for (const { uuid: serviceId } of services) {
        if (!current(token) || connected !== id) return
        const response = await call('getBLEDeviceCharacteristics', { ...params, serviceId })
        for (const characteristic of response.characteristics || []) {
          result.push({ ...characteristic, serviceId })
        }
      }
      if (!current(token) || connected !== id) return
      characteristics = result
      message = result.length ? '已连接' : '已连接，设备未返回特征值'
      emit()
    } finally {
      if (connecting === id) connecting = ''
    }
  }

  async function operate(characteristic, action, payload) {
    if (!connected || !characteristics.some(item => item.uuid === characteristic.uuid && item.serviceId === characteristic.serviceId)) throw new Error('请连接设备并选择特征值')
    const properties = characteristic.properties || {}
    const options = { deviceId: connected, serviceId: characteristic.serviceId,
      characteristicId: characteristic.uuid }
    if (action === 'read' && properties.read) {
      const result = await call('readBLECharacteristicValue', options)
      if (result.value instanceof ArrayBuffer && active && options.deviceId === connected) {
        value = bufferHex(result.value)
        emit()
      }
    } else if (action === 'notify' && (properties.notify || properties.indicate)) {
      await call('notifyBLECharacteristicValueChange', { ...options, state: payload !== false })
    } else if (action === 'write' && (properties.write || properties.writeNoResponse)) {
      const writeType = properties.write ? 'write' : 'writeNoResponse'
      await call('writeBLECharacteristicValue', { ...options, writeType, value: hexBuffer(payload) })
    } else {
      throw new Error('此特征值不支持所选操作')
    }
  }

  async function close() {
    const opened = ready || scanning || !!connecting || !!connected
    const wasScanning = scanning
    const ids = new Set([connecting, connected].filter(Boolean))
    active = ready = scanning = false
    connected = connecting = ''
    characteristics = []
    value = ''
    message = '等待扫描'
    epoch += 1
    clearTimeout(timer)
    unsubscribers.forEach(unsubscribe => unsubscribe())
    unsubscribers = []
    emit()
    if (wasScanning) await attempt('stopBluetoothDevicesDiscovery')
    await Promise.all([...ids].map(deviceId => attempt('closeBLEConnection', { deviceId })))
    if (opened) await attempt('closeBluetoothAdapter')
  }

  return { start, stop, connect, disconnect, operate, close }
}
