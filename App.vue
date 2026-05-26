<script>
	export default {
		onLaunch: function() {
			console.log('智能计划本 启动');
		},
		onShow: function() {
			console.log('App Show');
		},
		onHide: function() {
			console.log('App Hide');
		}
	}
</script>

<style>
	/* Global reset and base */
	page {
		background: #f0f4f8;
		font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
		-webkit-font-smoothing: antialiased;
	}

	/* Make all elements use border-box */
	*,
	*::before,
	*::after {
		box-sizing: border-box;
	}

	/* Fix uni-app placeholder divs - match page background */
	uni-page-head .uni-placeholder {
		background: #1a1a2e !important;
	}

	uni-tabbar .uni-placeholder {
		background: #f0f4f8 !important;
	}

	/* Reset button defaults comprehensively */
	button {
		margin: 0;
		padding: 0;
		background: none;
		border: none;
		border-radius: 0;
		line-height: inherit;
		font-size: inherit;
		color: inherit;
	}

	button::after {
		display: none !important;
		border: none !important;
	}

	/* Input reset */
	input {
		outline: none;
	}

	/* Fix uni-app view elements - they default to display:inline in H5 */
	uni-page-body,
	uni-page-wrapper,
	uni-page,
	uni-app,
	uni-tabbar,
	uni-page-head {
		display: block;
	}

	/* All view elements should be block by default, like divs */
	view {
		display: block;
		max-width: 100%;
	}
</style>
