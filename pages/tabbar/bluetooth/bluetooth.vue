<template>
  <view class="page">
    <view v-if="!supported" class="panel">
      <text class="title">蓝牙连接</text>
      <text>当前平台不提供本应用使用的低功耗蓝牙接口。请在 Android、iOS App 或微信小程序真机上使用。</text>
    </view>
    <template v-else>
      <view class="panel">
        <text class="title">蓝牙连接</text>
        <text role="status">{{ error || message }}</text>
        <view class="actions">
          <button size="mini" :disabled="busy || scanning" @click="scan">开始扫描</button>
          <button size="mini" :disabled="busy || !scanning" @click="perform(() => session.stop())">停止扫描</button>
          <button size="mini" :disabled="busy || !connected" @click="perform(() => session.disconnect())">断开连接</button>
        </view>
      </view>
      <view class="panel">
        <text class="title">设备 · {{ devices.length }}</text>
        <view v-for="device in devices" :key="device.deviceId" class="row">
          <text>{{ device.name || device.localName || '未命名设备' }} · {{ device.RSSI ?? '—' }} dBm</text>
          <button size="mini" :disabled="busy || connected === device.deviceId"
                  @click="perform(() => session.connect(device.deviceId))">
            {{ connected === device.deviceId ? '已连接' : '连接' }}
          </button>
        </view>
      </view>
      <view v-if="connected" class="panel">
        <text class="title">服务与特征值</text>
        <input v-model="payload" placeholder="写入数据（十六进制，如 01 FF）" maxlength="120" />
        <view v-for="item in characteristics" :key="item.serviceId + item.uuid" class="characteristic">
          <text>服务 {{ item.serviceId }}</text>
          <text>特征值 {{ item.uuid }}</text>
          <view class="actions">
            <button v-if="item.properties?.read" size="mini" :disabled="busy" @click="action(item, 'read')">读取</button>
            <button v-if="item.properties?.write || item.properties?.writeNoResponse" size="mini" :disabled="busy" @click="action(item, 'write')">写入</button>
            <button v-if="item.properties?.notify || item.properties?.indicate" size="mini" :disabled="busy" @click="action(item, 'notify')">开启通知</button>
            <button v-if="item.properties?.notify || item.properties?.indicate" size="mini" :disabled="busy" @click="action(item, 'notify', false)">关闭通知</button>
          </view>
        </view>
        <text v-if="value" class="value" selectable>{{ value }}</text>
      </view>
    </template>
  </view>
</template>

<script>
import { createBleSession, bleMessage } from '../../../lib/ble.mjs'

function requestAndroidPermissions() {
  // #ifdef APP-PLUS
  if (typeof plus !== 'undefined' && plus.os.name === 'Android') {
    const sdk = plus.android.importClass('android.os.Build$VERSION').SDK_INT
    const permissions = sdk >= 31
      ? ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT']
      : ['android.permission.ACCESS_FINE_LOCATION']
    return new Promise((resolve, reject) => {
      plus.android.requestPermissions(permissions, result => {
        if (permissions.every(permission => (result.granted || []).includes(permission))) resolve()
        else reject(new Error('未获得蓝牙扫描权限，请在系统设置中授权'))
      }, () => reject(new Error('无法请求蓝牙权限')))
    })
  }
  // #endif
  return Promise.resolve()
}

export default {
  data() {
    return { supported: false, session: null, devices: [], characteristics: [], value: '',
      message: '等待扫描', error: '', connected: '', payload: '', busy: false, scanning: false,
      epoch: 0, closing: null }
  },
  onLoad() {
    // #ifdef APP-PLUS || MP-WEIXIN
    this.supported = typeof uni.openBluetoothAdapter === 'function'
    // #endif
    if (this.supported) this.session = createBleSession(uni, state => Object.assign(this, state))
  },
  onHide() { this.closeSession() },
  onUnload() { this.closeSession() },
  methods: {
    scan() {
      const epoch = this.epoch
      return this.perform(async () => {
        await requestAndroidPermissions()
        if (epoch === this.epoch) await this.session.start()
      })
    },
    action(item, verb, value = this.payload) {
      return this.perform(async () => {
        await this.session.operate(item, verb, value)
        if (this.connected) this.message = verb === 'read' ? '已请求读取，等待设备返回' : '操作成功'
      })
    },
    async perform(action) {
      if (this.busy || !this.session) return
      this.busy = true
      this.error = ''
      const epoch = this.epoch
      try {
        await this.closing
        if (epoch === this.epoch) await action()
      } catch (error) {
        if (epoch === this.epoch) this.error = bleMessage(error)
      } finally {
        if (epoch === this.epoch) this.busy = false
      }
    },
    closeSession() {
      if (!this.session) return
      this.epoch += 1
      this.busy = false
      this.error = ''
      const previous = this.closing
      const closing = this.session.close()
      this.closing = Promise.all([previous, closing])
    },
  },
}
</script>

<style scoped>
.page { padding: 24rpx; color: #1a1a2e; background: #f0f4f8; min-height: 100%; }
.panel { padding: 24rpx; margin-bottom: 20rpx; background: white; border-radius: 16rpx; }
.title, .characteristic text, .value { display: block; overflow-wrap: anywhere; }
.title { font-size: 34rpx; font-weight: 700; margin-bottom: 14rpx; }
.actions, .row { display: flex; flex-wrap: wrap; align-items: center; gap: 12rpx; margin-top: 16rpx; }
.row > text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.characteristic { margin-top: 20rpx; }
.panel input { height: 76rpx; border: 1px solid #b7c5d5; border-radius: 8rpx; padding: 8rpx; margin-top: 14rpx; }
button[size="mini"] { background: #0f3460; color: white; border-radius: 8rpx; }
button[disabled] { opacity: .55; }
</style>
