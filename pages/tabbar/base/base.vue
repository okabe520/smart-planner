<template>
	<view class="page">
		<view class="form">
			<view class="field">
				<text class="label">计划使用天数</text>
				<text class="field-hint">任务将在这段时间内自动安排</text>
				<input
					class="input"
					type="digit"
					placeholder="例如：7"
					v-model="days"
				/>
			</view>

			<view class="field">
				<text class="label">每日任务开始时间</text>
				<view class="time-row">
					<input class="time-input" type="digit" placeholder="时" maxlength="2" v-model="startHour" />
					<text class="time-sep">:</text>
					<input class="time-input" type="digit" placeholder="分" maxlength="2" v-model="startMinute" />
				</view>
			</view>

			<view class="field">
				<text class="label">每日任务结束时间</text>
				<view class="time-row">
					<input class="time-input" type="digit" placeholder="时" maxlength="2" v-model="endHour" />
					<text class="time-sep">:</text>
					<input class="time-input" type="digit" placeholder="分" maxlength="2" v-model="endMinute" />
				</view>
			</view>

			<view class="field">
				<text class="label">任务间休息时间（分钟）</text>
				<text class="field-hint">相邻任务之间的间隔时间</text>
				<input
					class="input"
					type="digit"
					placeholder="例如：10"
					v-model="breakTime"
				/>
			</view>

			<view v-if="preview.show" class="preview-card">
				<text class="preview-title">📅 时间概览</text>
				<view class="preview-row">
					<text class="preview-label">每日可用时长</text>
					<text class="preview-value">{{ preview.hours }}小时{{ preview.minutes }}分钟</text>
				</view>
				<view class="preview-row">
					<text class="preview-label">计划天数</text>
					<text class="preview-value">{{ preview.days || 0 }}天</text>
				</view>
				<view class="preview-row">
					<text class="preview-label">最大任务容量</text>
					<text class="preview-value">约{{ preview.capacity }}个任务</text>
				</view>
			</view>

			<button class="submit-btn" @click="submit">
				保存设置
			</button>

			<view v-if="success" class="msg success">
				<text>✓ 设置已保存！</text>
			</view>
			<view v-if="error" class="msg error">
				<text>{{ errorMsg }}</text>
			</view>
		</view>
	</view>
</template>

<script>
export default {
	data() {
		return {
			days: "",
			startHour: "",
			startMinute: "",
			endHour: "",
			endMinute: "",
			breakTime: "",
			success: false,
			error: false,
			errorMsg: "",
			_timer: null,
			preview: { show: false, hours: 0, minutes: 0, days: 0, capacity: 0 }
		}
	},
	onLoad() {
		this.days = uni.getStorageSync("days") || "";
		this.startHour = uni.getStorageSync("startHour") || "";
		this.startMinute = uni.getStorageSync("startMinute") || "";
		this.endHour = uni.getStorageSync("endHour") || "";
		this.endMinute = uni.getStorageSync("endMinute") || "";
		this.breakTime = uni.getStorageSync("breakTime") || "";
	},
	methods: {
		updatePreview() {
			const startH = Number(this.startHour);
			const startM = Number(this.startMinute);
			const endH = Number(this.endHour);
			const endM = Number(this.endMinute);
			const daysNum = Number(this.days);
			const breakNum = Number(this.breakTime) || 0;

			if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM) || isNaN(daysNum)) {
				this.preview.show = false;
				return;
			}

			const totalMin = (endH * 60 + endM) - (startH * 60 + startM);
			if (totalMin <= 0) {
				this.preview.show = false;
				return;
			}

			this.preview.show = true;
			this.preview.hours = Math.floor(totalMin / 60);
			this.preview.minutes = totalMin % 60;
			this.preview.days = daysNum;
			this.preview.capacity = Math.floor((totalMin * daysNum) / (30 + breakNum));
		},

		submit() {
			const fields = [this.days, this.startHour, this.startMinute, this.endHour, this.endMinute, this.breakTime];
			if (fields.some(f => !f || String(f).trim() === "")) {
				this.showError("请填写所有字段");
				return;
			}

			const days = Number(this.days);
			const startHour = Number(this.startHour);
			const startMinute = Number(this.startMinute);
			const endHour = Number(this.endHour);
			const endMinute = Number(this.endMinute);
			const breakTime = Number(this.breakTime);

			if ([days, startHour, startMinute, endHour, endMinute, breakTime].some(isNaN)) {
				this.showError("所有字段必须为有效数字");
				return;
			}

			if (startHour < 0 || startHour > 23 || endHour < 0 || endHour > 23) {
				this.showError("小时必须在0-23之间");
				return;
			}
			if (startMinute < 0 || startMinute > 59 || endMinute < 0 || endMinute > 59) {
				this.showError("分钟必须在0-59之间");
				return;
			}

			const start = startHour * 60 + startMinute;
			const end = endHour * 60 + endMinute;

			if (start >= end) {
				this.showError("开始时间必须早于结束时间");
				return;
			}
			if (days <= 0) {
				this.showError("使用天数必须大于0");
				return;
			}
			if (breakTime < 0) {
				this.showError("休息时间不能为负数");
				return;
			}

			uni.setStorageSync('days', days);
			uni.setStorageSync('start', start);
			uni.setStorageSync('end', end);
			uni.setStorageSync("breakTime", breakTime);
			uni.setStorageSync("startHour", startHour);
			uni.setStorageSync("startMinute", startMinute);
			uni.setStorageSync("endHour", endHour);
			uni.setStorageSync("endMinute", endMinute);

			this.showSuccess();
		},

		showSuccess() {
			this.success = true;
			this.error = false;
			this.errorMsg = "";
			this.updatePreview();
			clearTimeout(this._timer);
			this._timer = setTimeout(() => {
				this.success = false;
			}, 2000);
		},

		showError(msg) {
			this.error = true;
			this.success = false;
			this.errorMsg = msg;
			clearTimeout(this._timer);
			this._timer = setTimeout(() => {
				this.error = false;
			}, 3000);
		}
	},
	beforeDestroy() {
		clearTimeout(this._timer);
	}
}
</script>

<style scoped>
.page {
	display: block;
	background: #f0f4f8;
	min-height: 100vh;
	padding-bottom: 40rpx;
}

.form {
	display: block;
	padding: 20rpx 30rpx 0;
}

.field {
	display: block;
	background: #fff;
	border-radius: 16rpx;
	padding: 28rpx;
	margin-bottom: 20rpx;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.04);
}

.label {
	font-size: 28rpx;
	color: #1a1a2e;
	font-weight: bold;
	display: block;
	margin-bottom: 6rpx;
}

.field-hint {
	font-size: 22rpx;
	color: #bbb;
	display: block;
	margin-bottom: 14rpx;
}

.input {
	background: #f5f7fa;
	border-radius: 10rpx;
	padding: 16rpx 20rpx;
	font-size: 28rpx;
	border: 2rpx solid transparent;
	width: 100%;
	box-sizing: border-box;
}

.input:focus {
	border-color: #0f3460;
}

.time-row {
	display: flex;
	align-items: center;
	margin-top: 10rpx;
}

.time-input {
	background: #f5f7fa;
	border-radius: 10rpx;
	padding: 16rpx 20rpx;
	font-size: 28rpx;
	width: 120rpx;
	text-align: center;
	border: 2rpx solid transparent;
	box-sizing: border-box;
}

.time-input:focus {
	border-color: #0f3460;
}

.time-sep {
	font-size: 36rpx;
	font-weight: bold;
	color: #1a1a2e;
	margin: 0 16rpx;
}

.preview-card {
	background: linear-gradient(135deg, #e8f4f8, #f0f8ff);
	border-radius: 16rpx;
	padding: 24rpx 28rpx;
	margin-bottom: 20rpx;
	border: 2rpx solid #d0e8f0;
}

.preview-title {
	font-size: 26rpx;
	font-weight: bold;
	color: #0f3460;
	display: block;
	margin-bottom: 16rpx;
}

.preview-row {
	display: flex;
	justify-content: space-between;
	padding: 8rpx 0;
}

.preview-label {
	font-size: 24rpx;
	color: #666;
}

.preview-value {
	font-size: 24rpx;
	font-weight: bold;
	color: #0f3460;
}

.submit-btn {
	display: block;
	width: 100%;
	background: linear-gradient(135deg, #0f3460, #1a1a2e);
	color: #fff;
	border-radius: 16rpx;
	padding: 28rpx 0;
	font-size: 32rpx;
	font-weight: bold;
	border: none;
	margin: 30rpx 0 20rpx;
	box-shadow: 0 6rpx 20rpx rgba(15, 52, 96, 0.3);
	text-align: center;
	line-height: 1.2;
}

.msg {
	text-align: center;
	padding: 20rpx;
	border-radius: 12rpx;
	font-size: 28rpx;
	font-weight: bold;
	margin-bottom: 20rpx;
}

.success {
	background: #e6f9f2;
	color: #00b783;
}

.error {
	background: #fff0f0;
	color: #e43d3d;
}
</style>
