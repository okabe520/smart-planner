import test from 'node:test'
import assert from 'node:assert/strict'
import { createBleSession, hexBuffer, bufferHex, bleMessage } from '../lib/ble.mjs'

function radio({ noOff = false } = {}) {
  const listeners = new Map(), calls = []
  const api = {}
  for (const evt of ['BluetoothDeviceFound','BluetoothAdapterStateChange',
    'BLEConnectionStateChange','BLECharacteristicValueChange']) {
    api['on' + evt] = fn => {
      if (!listeners.has(evt)) listeners.set(evt,new Set())
      listeners.get(evt).add(fn)
    }
    if (!noOff) api['off' + evt] = fn => listeners.get(evt).delete(fn)
  }
  const answers = { getBLEDeviceServices: {services:[{uuid:'s'}]},
    getBLEDeviceCharacteristics: {characteristics:[{uuid:'c',properties:{read:true,write:true,notify:true}}]} }
  for (const name of ['openBluetoothAdapter','closeBluetoothAdapter','startBluetoothDevicesDiscovery',
    'stopBluetoothDevicesDiscovery','createBLEConnection','closeBLEConnection','getBLEDeviceServices',
    'getBLEDeviceCharacteristics','readBLECharacteristicValue','writeBLECharacteristicValue',
    'notifyBLECharacteristicValueChange']) {
    api[name] = options => { calls.push({name,options}); options.success(answers[name]) }
  }
  return { api, calls, listeners, emit(event,value) {
    for (const listener of listeners.get(event) || []) listener(value)
  }}
}

test('HEX validation and Buffer operations', () => {
  assert.equal(bufferHex(hexBuffer('aB 1f 00')),'AB 1F 00')
  for (const s of ['', 'A','1Z','AA'.repeat(21)]) assert.throws(() => hexBuffer(s),/十六进制/)
})

test('scan deduplicates devices, then connects and uses supported operations', async () => {
  const r=radio()
  let state
  const s=createBleSession(r.api, data => { state=data })
  await s.start()
  r.emit('BluetoothDeviceFound',{devices:[{deviceId:'D'},{deviceId:'D',name:'device'}]})
  assert.equal(state.devices.length,1)
  await s.connect('D')
  assert.equal(state.scanning,false)
  assert.equal(state.connected,'D')
  const characteristic={...state.characteristics[0]}
  await s.operate(characteristic,'read')
  await s.operate(characteristic,'write','01 FF')
  await s.operate(characteristic,'notify')
  await s.operate(characteristic,'notify',false)
  const characteristicCalls=r.calls.slice(-4)
  assert.deepEqual(characteristicCalls.map(c=>c.name),[
    'readBLECharacteristicValue','writeBLECharacteristicValue',
    'notifyBLECharacteristicValueChange','notifyBLECharacteristicValueChange'])
  assert.equal(bufferHex(characteristicCalls[1].options.value),'01 FF')
  assert.equal(characteristicCalls[3].options.state,false)
  r.emit('BLECharacteristicValueChange',{deviceId:'D',serviceId:'s',characteristicId:'c',value:hexBuffer('77')})
  assert.match(state.value,/77/)
  await s.disconnect()
  assert.equal(state.connected,'')
  await assert.rejects(s.operate(characteristic,'read'),/连接/)
  await s.close()
  assert.equal([...r.listeners.values()].reduce((sum,list)=>sum+list.size,0),0)
})

test('external disconnect clears services and prevents further reads', async () => {
  const r=radio()
  let state
  const s=createBleSession(r.api, data => { state=data })
  await s.start()
  r.emit('BluetoothDeviceFound',{devices:[{deviceId:'D'}]})
  await s.connect('D')
  const characteristic=state.characteristics[0]
  r.emit('BLEConnectionStateChange',{deviceId:'D',connected:false})
  assert.equal(state.connected,'')
  assert.deepEqual(state.characteristics,[])
  await assert.rejects(s.operate(characteristic,'read'),/连接/)
  await s.close()
})

test('scan timeout stops discovery and reports the empty result', async () => {
  const r=radio()
  let state
  const s=createBleSession(r.api, data => { state=data }, {scanMs:5})
  await s.start()
  await new Promise(resolve=>setTimeout(resolve,25))
  assert.equal(state.scanning,false)
  assert.equal(state.message,'未发现设备')
  await s.close()
})

test('adapter disabled and denied permission have different feedback', async () => {
  const r=radio()
  r.api.openBluetoothAdapter = ({fail}) => fail({errCode:10001})
  const session=createBleSession(r.api,()=>{})
  await assert.rejects(session.start(),e=>/不可用/.test(bleMessage(e)))
  assert.match(bleMessage({errMsg:'openBluetoothAdapter:fail auth deny'}),/权限/)
  await session.close()
})

test('late connection is closed when leaving the page', async () => {
  const r=radio()
  let finish
  const s=createBleSession(r.api,()=>{}, {requestMs:80})
  r.api.createBLEConnection = ({success}) => { finish=success }
  await s.start()
  r.emit('BluetoothDeviceFound',{devices:[{deviceId:'D'}]})
  const connect=s.connect('D')
  await new Promise(resolve=>setImmediate(resolve))
  await s.close()
  finish()
  await connect
  assert.ok(r.calls.filter(c=>c.name==='closeBLEConnection').length >= 1)
  assert.ok(r.calls.some(c=>c.name==='closeBluetoothAdapter'))
})

test('runtimes without off events reuse one inert listener', async () => {
  const r=radio({noOff:true})
  const s=createBleSession(r.api,()=>{})
  for (let i=0;i<3;i++) { await s.start(); await s.close() }
  assert.equal(r.listeners.get('BluetoothDeviceFound').size,1)
})

test('connection timeout can be retried and late success is closed', async () => {
  const r=radio()
  let complete
  r.api.createBLEConnection = ({success}) => { complete=success }
  const s=createBleSession(r.api,()=>{}, {requestMs:10})
  await s.start()
  r.emit('BluetoothDeviceFound',{devices:[{deviceId:'D'}]})
  await assert.rejects(s.connect('D'),/超时/)
  complete()
  assert.ok(r.calls.some(c=>c.name==='closeBLEConnection'))
  await s.close()
})
