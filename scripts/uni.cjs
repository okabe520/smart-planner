const { resolve } = require('node:path')

process.env.UNI_INPUT_DIR ||= resolve(__dirname, '..')
require('@dcloudio/vite-plugin-uni/bin/uni.js')
