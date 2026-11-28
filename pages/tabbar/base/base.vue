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
					v-model="days" data-testid="days" @input="success = false; error = false"
				/>
			</view>

			<view class="field">
				<text class="label">每日任务开始时间</text>
				<view class="time-row">
					<input class="time-input" type="digit" placeholder="时" maxlength="2" v-model="startHour" data-testid="startHour" @input="success = false; error = false" />
					<text class="time-sep">:</text>
					<input class="time-input" type="digit" placeholder="分" maxlength="2" v-model="startMinute" data-testid="startMinute" @input="success = false; error = false" />
				</view>
			</view>

			<view class="field">
				<text class="label">每日任务结束时间</text>
				<view class="time-row">
					<input class="time-input" type="digit" placeholder="时" maxlength="2" v-model="endHour" data-testid="endHour" @input="success = false; error = false" />
					<text class="time-sep">:</text>
					<input class="time-input" type="digit" placeholder="分" maxlength="2" v-model="endMinute" data-testid="endMinute" @input="success = false; error = false" />
				</view>
			</view>

			<view class="field">
				<text class="label">任务间休息时间（分钟）</text>
				<text class="field-hint">相邻任务之间的间隔时间</text>
				<input
					class="input"
					type="digit"
					placeholder="例如：10"
					v-model="breakTime" data-testid="breakTime" @input="success = false; error = false"
				/>
			</view>

			<view v-if="preview.show" class="preview-card">
				<text class="preview-title">📅 时间概览</text>
				<view class="preview-row">
					<text class="preview-label">每日可用时长</text>
					<text class="preview-value">{{ preview.minutes }} 分钟</text>
				</view>
				<view class="preview-row">
					<text class="preview-label">计划天数</text>
					<text class="preview-value">{{ preview.days || 0 }}天</text>
				</view>
				<view class="preview-row">
					<text class="preview-label">规划期总时长（含休息）</text>
					<text class="preview-value">{{ preview.capacity }} 分钟</text>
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
import { storage } from '../../../lib/uni-storage.js'
import { defaults, formFromSettings, settingsFromForm, loadPlanner, saveSettings } from '../../../lib/planner.mjs'

export default {
  data() {
    return { ...formFromSettings(defaults), success: false, error: false, errorMsg: '' }
  },
  onShow() {
    const { state, warning } = loadPlanner(storage)
    Object.assign(this, formFromSettings(state.settings))
    this.success = false
    this.error = !!warning
    this.errorMsg = warning
  },
  computed: {
    preview() {
      try {
        const settings = settingsFromForm(this)
        const minutes = settings.end - settings.start
        return { show: true, days: settings.days, minutes, capacity: settings.days * minutes }
      } catch {
        return { show: false }
      }
    },
  },
  methods: {
    submit() {
      try {
        saveSettings(storage, settingsFromForm(this))
        this.success = true
        this.error = false
      } catch (error) {
        this.success = false
        this.error = true
        this.errorMsg = error.message
      }
    },
  },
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
	height: 80rpx;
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
	height: 80rpx;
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
