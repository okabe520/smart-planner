<template>
	<view class="planner">
		<view class="date-bar">
			<text class="date-text">{{ todayText }}</text>
		</view>

		<view class="quote-card">
			<text class="quote-icon">"</text>
			<text class="quote-text">{{ quote }}</text>
		</view>

		<view class="stats" v-if="tasks.length > 0">
			<view class="stat-item">
				<text class="stat-num">{{ tasks.length }}</text>
				<text class="stat-label">总任务</text>
			</view>
			<view class="stat-divider"></view>
			<view class="stat-item">
				<text class="stat-num done">{{ doneCount }}</text>
				<text class="stat-label">已完成</text>
			</view>
			<view class="stat-divider"></view>
			<view class="stat-item">
				<text class="stat-num pending">{{ tasks.length - doneCount }}</text>
				<text class="stat-label">待完成</text>
			</view>
		</view>

		<view v-if="tasks.length === 0" class="empty-state">
			<text class="empty-icon">📋</text>
			<text class="empty-title">暂无任务</text>
			<text class="empty-desc">前往"新任务"页面创建你的第一个计划</text>
		</view>

		<view v-for="(task, index) in tasks" :key="index">
			<view v-if="task.special" class="day-header">
				<text class="day-badge">{{ task.special }}</text>
				<view class="day-line"></view>
			</view>
			<view :class="['task-card', task.done ? 'task-done' : '']">
				<view class="task-left" @click="toggleDone(index)">
					<view :class="['checkbox', task.done ? 'checked' : '']">
						<text v-if="task.done" class="check-mark">✓</text>
					</view>
				</view>
				<view class="task-body">
					<view class="task-top">
						<text :class="['task-name', task.done ? 'name-done' : '']">{{ task.name }}</text>
						<view :class="['priority-tag', priorityClass(task.priority)]">
							P{{ task.priority }}
						</view>
					</view>
					<view class="task-meta">
						<text class="meta-item">🕐 {{ task.duration }}分钟</text>
						<text class="meta-item">№ {{ task.num }}</text>
					</view>
					<text class="task-time">{{ task.time }}</text>
				</view>
				<view class="task-right">
					<button class="del-btn" @click="deleteTask(index)">✕</button>
				</view>
			</view>
		</view>

		<view v-if="tasks.length > 0" class="footer-note">
			<text>点击任务左侧圆圈标记完成状态</text>
		</view>
	</view>
</template>

<script>
const quotes = [
	"活着就是为了改变世界，难道还有其他原因吗？",
	"不要为成功而努力，要为做一个有价值的人而努力。",
	"你要按照自己的意愿生活，因为你只有一次生命机会。",
	"不管你做什么，都要热爱你所做的事情。",
	"人生就是一场修行。",
	"学习不是因为缺少时间而是缺少努力。",
	"为未来投资的人是对现实忠实的人。",
	"感到晚了的时候其实是最快的时候。",
	"生活若剥去理想、梦想、幻想，那生命便只是一堆空架子。",
	"一切伟大的行动和思想，都有一个微不足道的开始。",
	"要向大目标走去，就得从小目标开始。",
	"现在睡觉的话会做梦，而现在学习的话会让梦实现。",
	"如果说时间是最宝贵的东西，那么浪费时间就是最大的挥霍。",
	"凡事都要有统一和决断，成功不站在自信的一方，而站在有计划的一方。",
	"只有远大理想，才有光辉前程。",
	"只要信念不变，终会走向成功。",
	"生命需要生活，生活需要创造。",
	"长风破浪会有时，直挂云帆济沧海。",
	"学向勤中得，萤窗万卷书。",
	"千淘万漉虽辛苦，吹尽狂沙始到金。",
	"少年辛苦终身事，莫向光阴惰寸功。",
	"古之立大事者，不惟有超世之才，亦必有坚韧不拔之志。",
	"纸上得来终觉浅，绝知此事要躬行。",
	"希望是人生前进引擎，理想是人生成功动力。",
	"只有面对困难，才能面向成功。",
];

export default {
	data() {
		return {
			quote: "",
			tasks: [],
			todayText: ""
		}
	},
	computed: {
		doneCount() {
			return this.tasks.filter(t => t.done).length;
		}
	},
	onLoad() {
		this.setTodayText();
		this.pickQuote();
		this.loadAndSchedule();
	},
	onShow() {
		this.loadAndSchedule();
	},
	methods: {
		setTodayText() {
			const now = new Date();
			const weekDays = ["日", "一", "二", "三", "四", "五", "六"];
			this.todayText = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 星期${weekDays[now.getDay()]}`;
		},

		pickQuote() {
			const stored = uni.getStorageSync("usedQuotes") || [];
			let available = quotes.filter(q => !stored.includes(q));
			if (available.length === 0) {
				available = quotes;
				stored.length = 0;
			}
			const picked = available[Math.floor(Math.random() * available.length)];
			stored.push(picked);
			uni.setStorageSync("usedQuotes", stored);
			this.quote = picked;
		},

		loadAndSchedule() {
			const tasks = uni.getStorageSync("tasks") || [];
			if (tasks.length === 0) {
				this.tasks = [];
				return;
			}

			tasks.sort((a, b) => b.priority - a.priority);

			const startHour = this.getStoredNum("startHour", 8);
			const startMinute = this.getStoredNum("startMinute", 0);
			const endHour = this.getStoredNum("endHour", 18);
			const endMinute = this.getStoredNum("endMinute", 0);
			const breakTime = this.getStoredNum("breakTime", 10);

			this.calculateSchedule(tasks, startHour, startMinute, endHour, endMinute, breakTime);
			this.tasks = tasks;
		},

		getStoredNum(key, fallback) {
			const val = uni.getStorageSync(key);
			if (val === "" || val === undefined || val === null) return fallback;
			return Number(val);
		},

		calculateSchedule(tasks, startHour, startMinute, endHour, endMinute, breakTime) {
			const dayEnd = endHour * 60 + endMinute;
			const dayStartH = startHour;
			const dayStartM = startMinute;

			let day = 1;
			tasks[0].h3 = dayStartH;
			tasks[0].m3 = dayStartM;
			tasks[0].special = "Day " + day;

			const n = tasks.length;
			for (let i = 0; i < n; i++) {
				tasks[i].num = i + 1;
				tasks[i].h4 = tasks[i].h3;
				tasks[i].m4 = tasks[i].m3 + tasks[i].duration;

				while (tasks[i].m4 >= 60) {
					tasks[i].h4 += 1;
					tasks[i].m4 -= 60;
				}

				if (tasks[i].h4 * 60 + tasks[i].m4 > dayEnd) {
					tasks[i].h3 = dayStartH;
					tasks[i].m3 = dayStartM;
					tasks[i].h4 = tasks[i].h3;
					tasks[i].m4 = tasks[i].m3 + tasks[i].duration;
					day += 1;
					tasks[i].special = "Day " + day;
					while (tasks[i].m4 >= 60) {
						tasks[i].h4 += 1;
						tasks[i].m4 -= 60;
					}
				} else {
					if (i > 0) {
						tasks[i].special = "";
					}
				}

				if (i < n - 1) {
					tasks[i + 1].h3 = tasks[i].h4;
					tasks[i + 1].m3 = tasks[i].m4 + breakTime;
					while (tasks[i + 1].m3 >= 60) {
						tasks[i + 1].h3 += 1;
						tasks[i + 1].m3 -= 60;
					}
				}

				tasks[i].time = this.formatTaskTime(tasks[i].h3, tasks[i].m3, tasks[i].h4, tasks[i].m4);

				if (tasks[i].done === undefined) {
					tasks[i].done = false;
				}
			}
		},

		formatTaskTime(h3, m3, h4, m4) {
			return this.pad(h3) + ":" + this.pad(m3) + " ~ " + this.pad(h4) + ":" + this.pad(m4);
		},

		pad(num) {
			return num > 9 ? String(num) : "0" + num;
		},

		priorityClass(priority) {
			if (priority >= 8) return "priority-high";
			if (priority >= 5) return "priority-mid";
			return "priority-low";
		},

		toggleDone(index) {
			this.tasks[index].done = !this.tasks[index].done;
			this.persistTasks();
		},

		deleteTask(index) {
			this.tasks.splice(index, 1);
			this.persistTasks();

			if (this.tasks.length === 0) {
				uni.showToast({ title: "所有任务已删除", icon: "none" });
				return;
			}

			const startHour = this.getStoredNum("startHour", 8);
			const startMinute = this.getStoredNum("startMinute", 0);
			const endHour = this.getStoredNum("endHour", 18);
			const endMinute = this.getStoredNum("endMinute", 0);
			const breakTime = this.getStoredNum("breakTime", 10);

			this.calculateSchedule(this.tasks, startHour, startMinute, endHour, endMinute, breakTime);
			uni.showToast({ title: "任务已删除", icon: "none" });
		},

		persistTasks() {
			const plain = this.tasks.map(t => ({
				name: t.name,
				duration: t.duration,
				priority: t.priority,
				done: t.done
			}));
			uni.setStorageSync("tasks", plain);
		}
	}
}
</script>

<style scoped>
.planner {
	display: block;
	background: #f0f4f8;
	min-height: 100vh;
	padding-bottom: 40rpx;
}

.date-bar {
	display: block;
	padding: 20rpx 40rpx;
	background: #fff;
	border-bottom: 1rpx solid #eee;
}

.date-text {
	font-size: 24rpx;
	color: #888;
}

.quote-card {
	display: block;
	background: #fff;
	margin: 20rpx 30rpx;
	padding: 30rpx;
	border-radius: 16rpx;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.06);
	position: relative;
}

.quote-icon {
	font-size: 60rpx;
	color: #0f3460;
	opacity: 0.12;
	position: absolute;
	top: 10rpx;
	left: 20rpx;
	font-family: Georgia, serif;
	line-height: 1;
}

.quote-text {
	font-size: 28rpx;
	color: #333;
	line-height: 1.6;
}

.stats {
	display: flex;
	margin: 0 30rpx 20rpx;
	background: #fff;
	border-radius: 16rpx;
	padding: 24rpx 0;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.05);
	justify-content: space-around;
	align-items: center;
}

.stat-item {
	display: flex;
	flex-direction: column;
	align-items: center;
	flex: 1;
}

.stat-num {
	font-size: 40rpx;
	font-weight: bold;
	color: #1a1a2e;
}

.stat-num.done { color: #00b783; }
.stat-num.pending { color: #f0ad4e; }

.stat-label {
	font-size: 22rpx;
	color: #999;
	margin-top: 4rpx;
}

.stat-divider {
	width: 2rpx;
	height: 50rpx;
	background: #e8e8e8;
}

.empty-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	margin: 100rpx 30rpx;
	background: #fff;
	border-radius: 16rpx;
	padding: 80rpx 40rpx;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.05);
}

.empty-icon { font-size: 80rpx; margin-bottom: 20rpx; }
.empty-title { font-size: 32rpx; color: #333; font-weight: bold; margin-bottom: 10rpx; }
.empty-desc { font-size: 26rpx; color: #999; }

.day-header {
	display: flex;
	align-items: center;
	margin: 20rpx 30rpx 10rpx;
}

.day-badge {
	background: linear-gradient(135deg, #0f3460, #1a1a2e);
	color: #fff;
	font-size: 24rpx;
	padding: 8rpx 24rpx;
	border-radius: 20rpx;
	font-weight: bold;
}

.day-line {
	flex: 1;
	height: 2rpx;
	background: #ddd;
	margin-left: 16rpx;
}

.task-card {
	display: flex;
	width: auto;
	background: #fff;
	margin: 10rpx 30rpx;
	border-radius: 16rpx;
	padding: 24rpx 20rpx;
	box-shadow: 0 2rpx 12rpx rgba(0,0,0,0.04);
	align-items: center;
}

.task-done {
	opacity: 0.55;
	background: #f8faf8;
}

.task-left {
	margin-right: 16rpx;
}

.checkbox {
	width: 44rpx;
	height: 44rpx;
	border-radius: 50%;
	border: 3rpx solid #ccc;
	display: flex;
	align-items: center;
	justify-content: center;
}

.checkbox.checked {
	background: #00b783;
	border-color: #00b783;
}

.check-mark {
	color: #fff;
	font-size: 26rpx;
	font-weight: bold;
}

.task-body {
	flex: 1;
	min-width: 0;
}

.task-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-bottom: 8rpx;
}

.task-name {
	font-size: 30rpx;
	font-weight: bold;
	color: #1a1a2e;
	flex: 1;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.name-done {
	text-decoration: line-through;
	color: #aaa;
}

.priority-tag {
	font-size: 20rpx;
	padding: 4rpx 14rpx;
	border-radius: 10rpx;
	color: #fff;
	font-weight: bold;
	margin-left: 12rpx;
	flex-shrink: 0;
}

.priority-high { background: #e43d3d; }
.priority-mid { background: #f0ad4e; }
.priority-low { background: #5bc0de; }

.task-meta {
	display: flex;
	gap: 20rpx;
	margin-bottom: 6rpx;
}

.meta-item {
	font-size: 22rpx;
	color: #888;
}

.task-time {
	font-size: 24rpx;
	color: #0f3460;
	font-weight: 500;
}

.task-right {
	margin-left: 12rpx;
}

.del-btn {
	width: 48rpx;
	height: 48rpx;
	border-radius: 50%;
	background: #fff;
	border: 2rpx solid #eee;
	color: #ccc;
	font-size: 22rpx;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	line-height: 1;
}

.footer-note {
	text-align: center;
	margin-top: 30rpx;
	font-size: 22rpx;
	color: #bbb;
}
</style>
