<template>
	<view class="page">
		<view v-if="isH5" class="h5-notice">
			<text class="notice-icon">📱</text>
			<text class="notice-title">蓝牙功能</text>
			<text class="notice-desc">蓝牙连接功能仅在 App 端可用</text>
			<text class="notice-detail">请使用 uni-app 打包为 Android APK 后，<br/>在手机上安装使用以连接蓝牙设备</text>
		</view>

		<template v-if="!isH5">
			<view class="row">
				<text>扫描状态：</text>
				<text>{{ msg }}</text>
			</view>
			<view class="row">
				<button class="button" size="mini" @click="startScan()">开始扫描</button>
				<button class="button" @click="stopScan()" size="mini">停止扫描</button>
				<button class="button" size="mini" @click="getAllScan()">获取所有</button>
				<button class="button" size="mini" @click="getConnected()">获取已连</button>
				<button class="button" size="mini" @click="getStatus()">获取状态</button>
			</view>
			<view class="row">
				<text>日志</text>
			</view>
			<scroll-view class="border list" scroll-y="true" :scroll-into-view="toBottom" :style="{width:'93vw',height:'25vh'}">
				<text class="log" selectable="true">{{ log }}</text>
				<view id="bottomId" class="log-bottom"></view>
			</scroll-view>
			<view class="row">
				<text>设备列表</text>
				<text>({{ deviceList.length }})</text>
			</view>
			<scroll-view class="border list" scroll-y="true" :style="{width:'93vw',height:'38vh'}">
				<view v-for="(item,index) in deviceList" :key="index" class="list-item">
					<view class="column">
						<text class="text">{{ item.name }}</text>
						<view class="row">
							<text class="text">{{ item.advertisServiceUUIDs.length }}</text>
							<text class="text">个主服务</text>
							<text class="text">信号强度</text>
							<text class="text">{{ item.RSSI }}</text>
							<button v-if="!item.connected" size="mini" class="button" @click="toConnect(item.deviceId)">连接</button>
							<button v-if="item.connected" size="mini" @click="disConnect(item.deviceId)">断开连接</button>
						</view>
					</view>
				</view>
			</scroll-view>
		</template>
	</view>
</template>

<script>
export default {
	data() {
		return {
			isH5: true,
			ble: null,
			_this: null,
			msg: '还未开始',
			log: '',
			deviceList: [],
			deviceMap: {},
			toBottom: ''
		}
	},
	onLoad() {
		try {
			this._this = this;
			this.initBluetooth();
			this.isH5 = false;
		} catch (e) {
			this.isH5 = true;
		}
	},
	methods: {
		initBluetooth() {
			// #ifdef APP-PLUS
			const _this = this;
			const ble = uni.requireNativePlugin('sand-plugin-bluetooth');
			this.ble = ble;

			ble.onBluetoothAdapterStateChange({}, (res) => {
				console.log('适配器状态变化', res);
				_this.msg = res.message;
				_this.addLog(res.message);
			});

			ble.onBluetoothDeviceFound({}, (res) => {
				console.log('发现了设备', res);
				if (res.status == '2500') {
					let devices = JSON.parse(res.devices);
					_this.addFindDevice(devices);
				}
			});

			ble.onBLEConnectionStateChange({}, (res) => {
				let deviceId = res.deviceId;
				let connected = res.connected;
				let list = [..._this.deviceList];
				let dev = list[_this.deviceMap[deviceId]];
				dev.connected = connected;
				_this.deviceList = list;
				_this.addLog(dev.name + "连接状态=" + connected);
				if (connected == true) {
					_this.notify(deviceId);
				}
			});

			ble.onBLECharacteristicValueChange({}, (res) => {
				_this.addLog('十六进制值:' + res.value);
				let value = res.value;
				_this.addLog('解析后的值:' + JSON.stringify(_this.hex2Bytes(value)));
			});

			ble.openBluetoothAdapter({}, (res) => {
				console.log(res);
				_this.msg = res.message;
				_this.addLog(res.message);
			});
			// #endif
		},

		startScan() {
			if (this.ble) {
				const _this = this;
				this.ble.startBluetoothDevicesDiscovery({}, (res) => {
					_this.msg = res.message;
				});
			}
		},

		stopScan() {
			if (this.ble) {
				const _this = this;
				this.ble.stopBluetoothDevicesDiscovery({}, (res) => {
					_this.msg = res.message;
					_this.addLog(res.message);
				});
			}
		},

		toConnect(deviceId) {
			if (!this.ble) return;
			const _this = this;
			this.ble.stopBluetoothDevicesDiscovery({}, (res) => {
				_this.addLog(res.message);
			});
			this.ble.createBLEConnection({ deviceId: deviceId }, (res) => {
				_this.addLog(res.message);
				_this.ble.addAutoReconnect({ deviceId: deviceId }, (res2) => {
					_this.addLog(res2.message);
				});
			});
		},

		disConnect(deviceId) {
			if (!this.ble) return;
			const _this = this;
			this.ble.removeAutoReconnect({ deviceId: deviceId }, (res) => {
				_this.addLog(res.message);
				_this.ble.closeBLEConnection({ deviceId: deviceId }, (res2) => {
					_this.addLog(res2.message);
				});
			});
		},

		notify(deviceId) {
			if (!this.ble) return;
			const _this = this;
			const ble = this.ble;
			let timeout = 0;
			setTimeout(() => {
				ble.getBLEDeviceServices({ deviceId: deviceId }, (res) => {
					console.log(res);
					if (res.status == '2500') {
						let services = JSON.parse(res.services);
						_this.addLog(res.message + "," + res.services);
						var diguiServices = function(serArr, index) {
							ble.getBLEDeviceCharacteristics({
								deviceId: deviceId,
								serviceId: serArr[index].uuid
							}, (res2) => {
								_this.addLog(res2.message + "," + res2.characteristics);
								let characteristics = JSON.parse(res2.characteristics);
								if (serArr[index].uuid.indexOf('1905') >= 0) {
									for (let j = 0; j < characteristics.length; j++) {
										let characteristic = characteristics[j];
										if (characteristic.properties.notify == true) {
											ble.notifyBLECharacteristicValueChange({
												deviceId: deviceId,
												serviceId: serArr[index].uuid,
												characteristicId: characteristic.uuid
											}, (res3) => {
												_this.addLog(res3.message);
											});
										}
										if (characteristic.properties.read == true) {
											ble.readBLECharacteristicValue({
												deviceId: deviceId,
												serviceId: serArr[index].uuid,
												characteristicId: characteristic.uuid
											}, (res3) => {
												_this.addLog(res3.message);
											});
										}
										if (characteristic.properties.write == true) {
											ble.writeBLECharacteristicValue({
												deviceId: deviceId,
												serviceId: serArr[index].uuid,
												characteristicId: characteristic.uuid,
												value: "01"
											}, (res3) => {
												_this.addLog(res3.message);
											});
										}
									}
								}
								let index2 = index + 1;
								if (index2 >= serArr.length) {
									return;
								} else {
									diguiServices(serArr, index2);
								}
							});
						};
						diguiServices(services, 0);
					} else {
						_this.addLog(res.message);
					}
				});
			}, timeout);
		},

		getAllScan() {
			if (!this.ble) return;
			const _this = this;
			this.ble.getBluetoothDevices({}, (res) => {
				_this.addLog('获取所有:' + res.devices);
				let arr = JSON.parse(res.devices);
				_this.addFindDevice(arr);
				for (let i = 0; i < arr.length; i++) {
					let dev = arr[i];
					if (dev.restore) {
						_this.addLog('准备恢复这台设备' + dev.name);
						_this.toConnect(dev.deviceId);
					}
				}
			});
		},

		getConnected() {
			if (!this.ble) return;
			const _this = this;
			this.ble.getConnectedBluetoothDevices({}, (res) => {
				_this.addLog('获取已连:' + res.devices);
			});
		},

		getStatus() {
			if (!this.ble) return;
			const _this = this;
			this.ble.getBluetoothAdapterState({}, (res) => {
				_this.addLog('获取状态:' + JSON.stringify(res));
			});
		},

		addLog(msg) {
			this.log = this.log + new Date().toLocaleString() + ":" + msg + "\r\n";
			this.toBottom = '';
			setTimeout(() => {
				this.toBottom = "bottomId";
			}, 200);
		},

		addFindDevice(devices) {
			let list = [...this.deviceList];
			for (let i = 0; i < devices.length; i++) {
				let dev = devices[i];
				if (this.deviceMap[dev.deviceId] >= 0) {
					let index = this.deviceMap[dev.deviceId];
					list.splice(index, 1, dev);
				} else {
					list.push(dev);
					this.deviceMap[dev.deviceId] = list.length - 1;
				}
			}
			this.deviceList = list;
		},

		hex2Bytes(hexStr) {
			var pos = 0;
			var len = hexStr.length;
			if (len % 2 != 0) {
				return null;
			}
			len /= 2;
			var hexA = [];
			for (var i = 0; i < len; i++) {
				var s = hexStr.substr(pos, 2);
				var v = parseInt(s, 16);
				hexA.push(v);
				pos += 2;
			}
			return hexA;
		}
	}
}
</script>

<style>
.page {
	display: block;
	background: #f0f4f8;
	min-height: 100vh;
}

.row {
	display: flex;
	flex-direction: row;
	align-items: flex-start;
	margin: 15px 10px;
	padding: 5px;
}

.button {
	width: 100px;
	font-size: 11px;
	background-color: #003366;
	color: white;
}

.border {
	border: solid 1px gray;
}

.list {
	padding-left: 3vw;
	padding-right: 3vw;
	padding-top: 3vw;
}

.list-item {
	background-color: #f8f8f8;
	border: solid 1px darkgray;
	box-shadow: 1px 1px 3px;
	margin-bottom: 3vw;
}

.text {
	height: 30px;
	line-height: 30px;
	margin-left: 5px;
}

.log {
	width: 87vw;
	font-size: 13px;
	color: #003366;
}

.log-bottom {
	height: 10vw;
}

/* H5 notice */
.h5-notice {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	background: #fff;
	margin: 60rpx 30rpx;
	padding: 80rpx 40rpx;
	border-radius: 16rpx;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.06);
	text-align: center;
}

.notice-icon {
	font-size: 80rpx;
	margin-bottom: 20rpx;
}

.notice-title {
	font-size: 36rpx;
	font-weight: bold;
	color: #1a1a2e;
	margin-bottom: 16rpx;
}

.notice-desc {
	font-size: 28rpx;
	color: #888;
	margin-bottom: 20rpx;
}

.notice-detail {
	font-size: 24rpx;
	color: #bbb;
	line-height: 1.6;
}
</style>
