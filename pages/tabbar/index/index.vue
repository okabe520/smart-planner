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

		<view v-if="warning || recovery.length" class="footer-note" role="status">
            <text v-if="warning">{{ warning }}</text>
            <view v-if="recovery.length">已保留 {{ recovery.length }} 条无法排程的原始记录</view>
            <view v-for="(item, index) in recovery" :key="index">{{ item?.raw?.name || '旧记录 ' + (index + 1) }} · {{ item?.reason || '原始内容无法解析' }}</view>
        </view>
        <view v-if="!warning && tasks.length === 0" class="empty-state">
			<text class="empty-icon">📋</text>
			<text class="empty-title">暂无任务</text>
			<text class="empty-desc">前往"新任务"页面创建你的第一个计划</text>
		</view>

		<view v-for="task in rows" :key="task.id">
			<view v-if="task.special" class="day-header">
				<text class="day-badge">{{ task.special }}</text>
				<view class="day-line"></view>
			</view>
			<view :class="['task-card', task.done ? 'task-done' : '']">
				<button class="task-left" role="checkbox" :aria-checked="task.done" :aria-label="task.name" @click="toggleDone(task)">
					<view :class="['checkbox', task.done ? 'checked' : '']">
						<text v-if="task.done" class="check-mark">✓</text>
					</view>
				</button>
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
					<button class="del-btn" :aria-label="'删除 ' + task.name" @click="removeTask(task.id)">✕</button>
				</view>
			</view>
		</view>

		<view v-if="tasks.length > 0" class="footer-note">
			<text>Day 1 是规划期的第一天。点击左侧圆圈更改完成状态。</text>
		</view>
	</view>
</template>

<script>
import { storage } from '../../../lib/uni-storage.js'
import { loadPlanner, schedule, formatTime, setTaskDone, deleteTask, defaults } from '../../../lib/planner.mjs'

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
    return { tasks: [], settings: { ...defaults }, recovery: [], warning: '', todayText: '', quote: '' }
  },
  computed: {
    doneCount() { return this.tasks.filter(task => task.done).length },
    rows() {
      const planned = schedule(this.tasks, this.settings)
      return [
        ...planned.days.flatMap(day => day.tasks.map((task, index) => ({
          ...task, special: index === 0 ? 'Day ' + day.day : '',
          time: formatTime(task.start) + ' ~ ' + formatTime(task.end),
        }))),
        ...planned.unscheduled.map((task, index) => ({
          ...task, special: index === 0 ? '未排程' : '', time: task.reason,
        })),
        ...planned.completed.map((task, index) => ({
          ...task, special: index === 0 ? '已完成' : '', time: '已完成，不占用计划时段',
        })),
      ].map((task, index) => ({ ...task, num: index + 1 }))
    },
  },
  onShow() {
    const now = new Date()
    const weekdays = '日一二三四五六'
    this.todayText = now.getFullYear() + '年' + (now.getMonth() + 1) + '月' + now.getDate()
      + '日 星期' + weekdays[now.getDay()]
    // Use the local civil day and a UTC ordinal to avoid daylight-saving shifts.
    const ordinal = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000
    this.quote = quotes[((ordinal % quotes.length) + quotes.length) % quotes.length]
    this.refreshPlan()
  },
  methods: {
    update(data) {
      this.tasks = data.tasks
      this.settings = data.settings
      this.recovery = data.recovery
    },
    refreshPlan() {
      const { state, warning } = loadPlanner(storage)
      this.update(state)
      this.warning = warning
    },
    priorityClass(p) { return p >= 8 ? 'priority-high' : p >= 5 ? 'priority-mid' : 'priority-low' },
    toggleDone(task) {
      this.apply(() => setTaskDone(storage, task.id, !task.done))
    },
    removeTask(id) {
      this.apply(() => deleteTask(storage, id))
    },
    apply(action) {
      try {
        this.update(action())
        this.warning = ''
      } catch (error) {
        this.warning = error.message
      }
    },
  },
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
	display: flex;
	flex: 0 0 auto;
	margin: 0 16rpx 0 0;
	padding: 10rpx;
	background: transparent;
	line-height: 1;
}

.task-left::after {
	border: 0;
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
	min-width: 0;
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
