<template>
	<view class="page">
		<view class="form">
			<view class="field">
				<text class="label">任务名称</text>
				<input
					class="input"
					type="text"
					placeholder="例如：复习数学第三章"
					v-model="taskName"
					@input="clearMessages"
				/>
			</view>

			<view class="field">
				<text class="label">预计用时（分钟）</text>
				<input
					class="input"
					type="digit"
					placeholder="例如：45"
					v-model="taskTime"
					@input="clearMessages"
				/>
			</view>

			<view class="field">
				<view class="label-row">
					<text class="label">优先度</text>
					<text class="label-hint">1-10，数字越大越优先</text>
				</view>
				<view class="priority-slider">
					<view
						v-for="i in 10"
						:key="i"
						:class="['dot', taskPriority >= i ? 'dot-active' : '']"
						@click="taskPriority = i; clearMessages()"
					>
						<text>{{ i }}</text>
					</view>
				</view>
				<input
					class="input input-small"
					type="digit"
					placeholder="或手动输入数字"
					v-model="taskPriority"
					@input="clearMessages"
				/>
			</view>

			<button class="submit-btn" @click="createTask">
				创建任务
			</button>

			<view v-if="success" class="msg success">
				<text>✓ 任务创建成功！</text>
			</view>
			<view v-if="error" class="msg error">
				<text>{{ errorMsg }}</text>
			</view>
		</view>

		<view class="tips">
			<text class="tips-title">💡 使用提示</text>
			<text class="tips-item">• 优先度越高（8-10）的任务会排在前面</text>
			<text class="tips-item">• 系统会根据你的时间设置自动安排日程</text>
			<text class="tips-item">• 在"设置"中配置每日可用时间段</text>
		</view>
	</view>
</template>

<script>
export default {
	data() {
		return {
			taskName: "",
			taskTime: "",
			taskPriority: "",
			success: false,
			error: false,
			errorMsg: "",
			_timer: null
		}
	},
	methods: {
		clearMessages() {
			this.success = false;
			this.error = false;
		},

		createTask() {
			const name = this.taskName.trim();
			const duration = this.taskTime.trim();
			const priority = this.taskPriority.toString().trim();

			if (!name || !duration || !priority) {
				this.showError("请填写所有字段");
				return;
			}
			if (isNaN(duration) || isNaN(priority)) {
				this.showError("用时和优先度必须是数字");
				return;
			}

			const durationNum = Number(duration);
			const priorityNum = Number(priority);

			if (durationNum <= 0) {
				this.showError("用时必须大于0");
				return;
			}
			if (priorityNum <= 0 || priorityNum > 10) {
				this.showError("优先度必须在1-10之间");
				return;
			}

			const task = {
				name: name,
				duration: durationNum,
				priority: priorityNum,
				done: false
			};

			let tasks = uni.getStorageSync("tasks") || [];
			tasks.push(task);
			uni.setStorageSync("tasks", tasks);

			this.taskName = "";
			this.taskTime = "";
			this.taskPriority = "";
			this.showSuccess();
		},

		showSuccess() {
			this.success = true;
			this.error = false;
			this.errorMsg = "";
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
	margin-bottom: 14rpx;
}

.label-row {
	display: flex;
	justify-content: space-between;
	align-items: baseline;
	margin-bottom: 14rpx;
}

.label-hint {
	font-size: 22rpx;
	color: #bbb;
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

.input-small {
	margin-top: 16rpx;
	font-size: 24rpx;
}

.priority-slider {
	display: flex;
	gap: 6rpx;
	flex-wrap: wrap;
}

.dot {
	width: 52rpx;
	height: 52rpx;
	border-radius: 10rpx;
	background: #f0f0f0;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 22rpx;
	color: #999;
	transition: all 0.15s;
}

.dot-active {
	background: linear-gradient(135deg, #0f3460, #1a1a2e);
	color: #fff;
	font-weight: bold;
	transform: scale(1.08);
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

.tips {
	display: block;
	background: #fff;
	margin: 20rpx 30rpx;
	border-radius: 16rpx;
	padding: 28rpx;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.04);
}

.tips-title {
	font-size: 28rpx;
	font-weight: bold;
	color: #1a1a2e;
	display: block;
	margin-bottom: 14rpx;
}

.tips-item {
	font-size: 24rpx;
	color: #888;
	display: block;
	line-height: 1.8;
}
</style>
